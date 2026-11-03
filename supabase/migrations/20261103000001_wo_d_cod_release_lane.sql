-- ==============================================================================
-- JAYEON OS — WO-D P0-3: COD settlement lane (issue #103, r228)
-- ==============================================================================
-- Defect (byte-verified at main @ 3199314):
--   find_releaseable_orders gated on payment_status = 'PAID' (Razorpay rail
--   only). COD orders live on COD_PENDING -> COD_PAID (mark-cod-collected),
--   so a delivered, cash-collected COD order NEVER entered the release scan:
--   the farmer's money had no system path to payout. Exposure rose the day
--   r225 fixed the web COD checkout P0 — the rail finally carries orders.
--
-- Design (r228 logic phase, adversarially settled):
--   * Admission set becomes ('PAID', 'COD_PAID'). Both mean "platform holds
--     the farmer's money": RAZORPAY = gateway capture (ESCROW_HOLD written by
--     the webhook), COD = cash in hand (ESCROW_HOLD written by
--     mark-cod-collected from this round on).
--   * The D-1 clock is unchanged for both rails: completed_at (stamped at the
--     COMPLETED transition by the any-writer trigger). For COD, delivery and
--     collection are the same doorstep event, so one clock is the ground
--     truth, not an approximation.
--   * The D-2 "established farmer" count now counts COD_PAID orders too: a
--     farmer's delivery track record is rail-blind. (Counting only online
--     orders would keep every COD-only farmer permanently in the
--     HELD_FOR_REVIEW bucket — a real operational penalty.)
--   * Per-farmer amounts stay aggregated from order_items x price_locked —
--     the system of record is rail-blind; COD items are priced identically.
--   * COD refunds stay MANUAL by design: there is no gateway to reverse, so
--     the admin refund route keeps refusing COD_PAID (PAID-only eligibility)
--     and cash reconciliation rides the dispute flow. Documented, not silent.
--
-- Idempotent + forward-only (CREATE OR REPLACE). Mirrored byte-identical in
-- apps/os-gateway/supabase/migrations/.

-- ─── 1. Scan RPC: COD joins the releaseable set ─────────────────────────────
CREATE OR REPLACE FUNCTION public.find_releaseable_orders(
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (order_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT o.id
    FROM public.orders o
    WHERE o.status = 'COMPLETED'
      AND o.completed_at IS NOT NULL
      AND o.completed_at < NOW() - INTERVAL '48 hours'
      -- WO-D P0-3 (r228): both "platform holds the money" states.
      -- RAZORPAY capture = PAID; COD cash in hand = COD_PAID.
      AND o.payment_status IN ('PAID', 'COD_PAID')
      AND NOT EXISTS (
          SELECT 1 FROM public.disputes d
          WHERE d.order_id = o.id
            AND d.status IN ('pending', 'under_investigation', 'escalated')
      )
      AND NOT EXISTS (
          SELECT 1 FROM public.escrow_ledger e
          WHERE e.order_id = o.id
            AND e.type = 'ESCROW_RELEASE'
      )
      AND NOT EXISTS (
          SELECT 1 FROM public.payouts p
          WHERE p.order_id = o.id
      )
    ORDER BY o.completed_at ASC
    LIMIT GREATEST(1, LEAST(p_limit, 500));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.find_releaseable_orders(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_releaseable_orders(INTEGER) TO service_role;

-- ─── 2. Release RPC: same admission set, rechecked under lock ───────────────
CREATE OR REPLACE FUNCTION public.release_escrow_for_order(
  p_order_id UUID,
  p_threshold BIGINT DEFAULT 10000000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public.orders;
    v_farmer RECORD;
    v_results JSONB := '[]'::jsonb;
    v_has_rows BOOLEAN := FALSE;
    v_established BOOLEAN;
    v_payout_status TEXT;
BEGIN
    SELECT * INTO v_order FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF v_order.id IS NULL THEN
        RAISE EXCEPTION 'release_escrow_for_order: order % not found', p_order_id;
    END IF;

    -- D-1 guards, rechecked under lock ------------------------------------
    IF v_order.status <> 'COMPLETED' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'order_not_completed');
    END IF;

    IF v_order.completed_at IS NULL
       OR v_order.completed_at > NOW() - INTERVAL '48 hours' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'dispute_window_open');
    END IF;

    -- WO-D P0-3 (r228): the admission set mirrors the scan exactly. A
    -- REFUND_INITIATED / REFUNDED / PARTIALLY_REFUNDED order refuses here
    -- (reason carries the vocabulary) — refund-vs-release serialization is
    -- the orders row's payment_status under FOR UPDATE, same discipline as
    -- the refund side's atomic claim.
    IF v_order.payment_status NOT IN ('PAID', 'COD_PAID') THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'payment_status_not_releasable',
                                  'payment_status', v_order.payment_status);
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.order_id = p_order_id
          AND d.status IN ('pending', 'under_investigation', 'escalated')
    ) THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'active_dispute');
    END IF;

    -- Audit-chain repair (idempotent, runs on EVERY path incl. replay):
    -- flip the capture-time hold row when present. Covers webhook-written
    -- RAZORPAY holds AND the COD holds mark-cod-collected writes (r228).
    UPDATE public.escrow_ledger
       SET status = 'RELEASED',
           processed_at = NOW(),
           updated_at = NOW()
     WHERE order_id = p_order_id
       AND type = 'ESCROW_HOLD'
       AND status = 'PENDING';

    -- Idempotency backstop: replay is a no-op with the prior outcome ------
    IF EXISTS (
        SELECT 1 FROM public.escrow_ledger e
        WHERE e.order_id = p_order_id AND e.type = 'ESCROW_RELEASE'
    ) THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', true,
                                  'replayed', true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.payouts p
        WHERE p.order_id = p_order_id
    ) THEN
        RAISE EXCEPTION 'release_escrow_for_order: order % has payouts rows but no ESCROW_RELEASE audit row', p_order_id;
    END IF;

    -- Per-farmer aggregation from the system of record ---------------------
    FOR v_farmer IN
        SELECT p.farmer_id,
               ROUND(SUM(oi.quantity * oi.price_locked))::BIGINT AS amount
        FROM public.order_items oi
        JOIN public.products p ON p.id = oi.product_id
        WHERE oi.order_id = p_order_id
          AND p.farmer_id IS NOT NULL
        GROUP BY p.farmer_id
    LOOP
        v_has_rows := TRUE;

        -- D-2 gate: established = >= 3 distinct completed orders whose money
        -- the platform held, on EITHER rail (WO-D r228: COD_PAID counts —
        -- a farmer's delivery track record is rail-blind).
        SELECT COUNT(DISTINCT o.id) >= 3
          INTO v_established
          FROM public.orders o
          JOIN public.order_items oi2 ON oi2.order_id = o.id
          JOIN public.products p2 ON p2.id = oi2.product_id
         WHERE p2.farmer_id = v_farmer.farmer_id
           AND o.status = 'COMPLETED'
           AND o.payment_status IN ('PAID', 'COD_PAID');

        -- Conservative at the exact boundary: >= threshold reviews.
        IF v_farmer.amount >= p_threshold OR NOT v_established THEN
            v_payout_status := 'HELD_FOR_REVIEW';
        ELSE
            v_payout_status := 'PENDING';
        END IF;

        INSERT INTO public.payouts (
            farmer_id, order_id, amount, status
        ) VALUES (
            v_farmer.farmer_id,
            p_order_id,
            v_farmer.amount,
            v_payout_status
        )
        ON CONFLICT DO NOTHING;

        v_results := v_results || jsonb_build_object(
            'farmer_id', v_farmer.farmer_id,
            'amount', v_farmer.amount,
            'status', v_payout_status
        );
    END LOOP;

    IF NOT v_has_rows THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'no_farmer_items');
    END IF;

    -- Audit chain: ESCROW_RELEASE row (DB backstop against double release)
    -- + flip the capture-time hold, when present (F-1).
    INSERT INTO public.escrow_ledger (
        order_id, type, amount, status, metadata
    ) VALUES (
        p_order_id,
        'ESCROW_RELEASE',
        (SELECT COALESCE(SUM((v->>'amount')::BIGINT), 0) FROM jsonb_array_elements(v_results) v),
        'RELEASED',
        jsonb_build_object('farmer_breakdown', v_results)
    )
    ON CONFLICT (order_id) WHERE type = 'ESCROW_RELEASE' DO NOTHING;

    RETURN jsonb_build_object(
        'order_id', p_order_id,
        'released', true,
        'replayed', false,
        'farmers', v_results
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_escrow_for_order(UUID, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_escrow_for_order(UUID, BIGINT) TO service_role;
