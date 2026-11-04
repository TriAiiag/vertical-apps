-- ==============================================================================
-- JAYEON OS — WO-E F-02: COD undo as one locked transaction (issue #103, r234)
-- ==============================================================================
-- Defect (byte-verified at main @ 902d900, r231):
--   The undo-cod-collected route flipped payment_status COD_PAID ->
--   COD_PENDING, then reversed the capture-time ESCROW_HOLD in a SECOND,
--   separate statement — and on failure only console.error'd, still
--   returning 200 success. A failed hold reversal left the ledger lying
--   (order says money NOT held; escrow_ledger says PENDING hold) with a
--   green UI on top. Stacked gaps: no fulfillment-status check (a COMPLETED
--   order could be un-paid after the fact) and no settlement guard (an
--   order already released to farmer payout could be un-paid, leaving the
--   farmer paid and the platform short — ledger corruption).
--
-- Design (r233 settled):
--   One RPC, one transaction, every guard rechecked under FOR UPDATE:
--     1. rail + state   — payment_method = 'COD', payment_status = 'COD_PAID'
--     2. 24h window     — same clock the route used (orders.updated_at)
--     3. fulfillment    — status IN ('COMPLETED','CANCELLED') refuses
--                         (terminal orders cannot un-collect; dispute flow)
--     4. settlement     — any ESCROW_RELEASE audit row or payouts row
--                         refuses (money already left the platform hold)
--   Then, ATOMICALLY: payment_status -> COD_PENDING AND the PENDING
--   ESCROW_HOLD rows -> REVERSED (append-of-state; ledger rows are never
--   deleted — same discipline as mark_holds_of_refunded_orders).
--
--   Refusals return structured JSONB reasons (fail-loud, operator-readable);
--   only a transport-level error raises, which the route surfaces as 500.
--   The route keeps its cheap pre-checks for UX; THIS function is the
--   authority under lock.
--
-- Mirrored byte-identical in apps/os-gateway/supabase/migrations/.
-- Forward-only, idempotent (CREATE OR REPLACE — house pattern).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.undo_cod_collection(
  p_order_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public.orders;
    v_holds_reversed INTEGER := 0;
BEGIN
    SELECT * INTO v_order FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF v_order.id IS NULL THEN
        RAISE EXCEPTION 'undo_cod_collection: order % not found', p_order_id;
    END IF;

    -- Guard 1: rail + state, rechecked under lock --------------------------
    IF v_order.payment_method <> 'COD' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'undone', false,
                                  'reason', 'not_cod_rail');
    END IF;

    IF v_order.payment_status <> 'COD_PAID' THEN
        -- The route pre-checked the transition; a mismatch here means a
        -- concurrent writer moved the row between read and lock.
        RETURN jsonb_build_object('order_id', p_order_id, 'undone', false,
                                  'reason', 'not_cod_paid',
                                  'payment_status', v_order.payment_status);
    END IF;

    -- Guard 2: the 24h undo window (route's clock: updated_at) -------------
    IF v_order.updated_at IS NULL
       OR v_order.updated_at < NOW() - INTERVAL '24 hours' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'undone', false,
                                  'reason', 'undo_window_expired');
    END IF;

    -- Guard 3: fulfillment — terminal orders cannot un-collect -------------
    -- COMPLETED stamps completed_at and starts the release clock
    -- (find_releaseable_orders); CANCELLED is terminal on the fulfillment
    -- side. Either way the dispute flow owns it, not the undo button.
    IF v_order.status IN ('COMPLETED', 'CANCELLED') THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'undone', false,
                                  'reason', 'order_terminal',
                                  'order_status', v_order.status);
    END IF;

    -- Guard 4: settlement — money that left the hold cannot be un-collected
    IF EXISTS (
        SELECT 1 FROM public.escrow_ledger e
        WHERE e.order_id = p_order_id
          AND e.type = 'ESCROW_RELEASE'
    ) THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'undone', false,
                                  'reason', 'already_released');
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.payouts p
        WHERE p.order_id = p_order_id
    ) THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'undone', false,
                                  'reason', 'already_paid_out');
    END IF;

    -- The atomic mutation: BOTH flips or NEITHER ---------------------------
    UPDATE public.orders
       SET payment_status = 'COD_PENDING',
           updated_at = NOW()
     WHERE id = p_order_id;

    UPDATE public.escrow_ledger
       SET status = 'REVERSED',
           processed_at = NOW(),
           updated_at = NOW()
     WHERE order_id = p_order_id
       AND type = 'ESCROW_HOLD'
       AND status = 'PENDING';

    GET DIAGNOSTICS v_holds_reversed = ROW_COUNT;

    RETURN jsonb_build_object(
        'order_id', p_order_id,
        'undone', true,
        'payment_status', 'COD_PENDING',
        'holds_reversed', v_holds_reversed
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.undo_cod_collection(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_cod_collection(UUID) TO service_role;
