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
-- Design (r233 settled, invariants hardened r242 after independent review):
--   One RPC, one transaction, every guard rechecked under FOR UPDATE:
--     1. rail + state   — payment_method = 'COD', payment_status = 'COD_PAID'
--     2. 24h window     — the DEDICATED cod_collected_at clock stamped by
--                         mark_cod_collection() (immutable under unrelated
--                         order updates); legacy rows collected before the
--                         column existed fall back to orders.updated_at,
--                         the best clock they ever had.
--     3. fulfillment    — status IN ('COMPLETED','CANCELLED') refuses
--                         (terminal orders cannot un-collect; dispute flow)
--     4. settlement     — any ESCROW_RELEASE audit row or payouts row
--                         refuses (money already left the platform hold)
--   Then, ATOMICALLY: payment_status -> COD_PENDING AND the PENDING
--   ESCROW_HOLD rows -> REVERSED (append-of-state; ledger rows are never
--   deleted — same discipline as mark_holds_of_refunded_orders).
--
--   Hold-row invariant (r242): the PENDING holds are counted BEFORE the
--   flip and the reversal count is asserted equal under the same lock.
--     * holds = 0 + cod_collected_at stamped  -> REFUSE
--       (hold_invariant_violation): every r242+ collection writes a hold
--       in the same transaction; zero holds means the audit trail is
--       broken and a human must look before the money state moves.
--     * holds = 0 + no collection clock      -> legacy pre-r242 collection
--       with no hold row: the ledger never recorded a hold, so there is
--       nothing to reverse — proceed, but SAY SO (hold_invariant =
--       'legacy_no_hold' in the return, never a silent zero).
--
--   The MARK side (mark_cod_collection) is also one transaction now: the
--   COD_PENDING -> COD_PAID flip, the cod_collected_at stamp and the
--   ESCROW_HOLD insert commit together — the old route's separate
--   console.error'd hold write is exactly what produced the ambiguous
--   legacy_zero-hold case this undo used to paper over.
--
--   Refusals return structured JSONB reasons (fail-loud, operator-readable);
--   only a transport-level error raises, which the route surfaces as 500.
--   The route keeps its cheap pre-checks for UX; THESE functions are the
--   authority under lock.
--
-- Mirrored byte-identical in apps/os-gateway/supabase/migrations/.
-- Forward-only, idempotent (CREATE OR REPLACE — house pattern).
-- ==============================================================================

-- ─── 0. The dedicated collection clock ───────────────────────────────────────
-- orders.updated_at is mutable by ANY order write (fulfillment, notes,
-- admin views) — it silently extended the 24h undo window. cod_collected_at
-- is written exactly once per collection by mark_cod_collection().
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS cod_collected_at TIMESTAMPTZ;

-- Legacy best-effort backfill: rows already COD_PAID before this column
-- existed get their most recent updated_at as the clock — the same value
-- the pre-r242 guard would have used, now FROZEN against later writes.
UPDATE public.orders
SET cod_collected_at = updated_at
WHERE
  payment_status = 'COD_PAID'
  AND cod_collected_at IS NULL;

-- ─── 1. Mark side: one transaction, money state + audit trail together ──────
CREATE OR REPLACE FUNCTION public.mark_cod_collection(
  p_order_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  SELECT * INTO v_order FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'mark_cod_collection: order % not found', p_order_id;
  END IF;

  IF v_order.payment_method <> 'COD' THEN
    RETURN jsonb_build_object('order_id', p_order_id, 'marked', false,
                              'reason', 'not_cod_rail');
  END IF;

  IF v_order.payment_status <> 'COD_PENDING' THEN
    RETURN jsonb_build_object('order_id', p_order_id, 'marked', false,
                              'reason', 'not_cod_pending',
                              'payment_status', v_order.payment_status);
  END IF;

  -- The atomic mutation: rail/state flip + dedicated clock + capture-time
  -- ESCROW_HOLD, all in THIS transaction. A hold-insert violation raises
  -- and rolls the flip back with it — money state and audit trail can no
  -- longer disagree (the old route's separate console.error'd write was
  -- the source of every ambiguous legacy case).
  UPDATE public.orders
  SET payment_status = 'COD_PAID',
      cod_collected_at = NOW(),
      updated_at = NOW()
  WHERE id = p_order_id;

  INSERT INTO public.escrow_ledger (
    order_id, type, amount, status, metadata
  ) VALUES (
    p_order_id,
    'ESCROW_HOLD',
    v_order.total_amount,
    'PENDING',
    jsonb_build_object(
      'rail', 'COD',
      'written_by', 'mark_cod_collection',
      'razorpay_order_id', v_order.razorpay_order_id
    )
  );

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'marked', true,
    'payment_status', 'COD_PAID',
    'cod_collected_at', NOW()
  );
END;
$$;

-- ─── 2. Undo side: guarded, invariant-asserting ──────────────────────────────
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
  v_pending_holds INTEGER := 0;
  v_holds_reversed INTEGER := 0;
  v_window_clock TIMESTAMPTZ;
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

  -- Guard 2: the 24h undo window — the dedicated collection clock when
  -- present (r242+ collections), updated_at only as the legacy fallback.
  v_window_clock := COALESCE(v_order.cod_collected_at, v_order.updated_at);
  IF v_window_clock IS NULL
     OR v_window_clock < NOW() - INTERVAL '24 hours' THEN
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

  -- Invariant numerator: the PENDING holds that exist NOW, under the same
  -- order lock that serializes every escrow writer for this order.
  SELECT COUNT(*) INTO v_pending_holds
  FROM public.escrow_ledger e
  WHERE e.order_id = p_order_id
    AND e.type = 'ESCROW_HOLD'
    AND e.status = 'PENDING';

  -- Invariant classification BEFORE any write -----------------------------
  IF v_pending_holds = 0 AND v_order.cod_collected_at IS NOT NULL THEN
    -- r242+ collections ALWAYS write a hold (same transaction as the
    -- flip). Zero holds with a collection clock means the audit trail is
    -- broken — refuse, change nothing, and say why.
    RETURN jsonb_build_object('order_id', p_order_id, 'undone', false,
                              'reason', 'hold_invariant_violation');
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

  IF v_holds_reversed <> v_pending_holds THEN
    RAISE EXCEPTION 'undo_cod_collection: hold invariant breach for order % — % pending counted, % reversed',
      p_order_id, v_pending_holds, v_holds_reversed;
  END IF;

  IF v_holds_reversed = 0 THEN
    -- Legacy pre-r242 collection: no hold row was ever written, so there
    -- is nothing to reverse. The money state flips honestly and the
    -- response SAYS the audit trail was never there.
    RETURN jsonb_build_object(
      'order_id', p_order_id,
      'undone', true,
      'payment_status', 'COD_PENDING',
      'holds_reversed', 0,
      'hold_invariant', 'legacy_no_hold'
    );
  END IF;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'undone', true,
    'payment_status', 'COD_PENDING',
    'holds_reversed', v_holds_reversed
  );
END;
$$;

-- ─── 3. Privileges via catalog enumeration (AGENTS.md §2/§3) ────────────────
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid,
           p.proname,
           pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('mark_cod_collection', 'undo_cod_collection')
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated',
      r.proname, r.args
    );
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.%I(%s) TO service_role',
      r.proname, r.args
    );
  END LOOP;
END
$$;
