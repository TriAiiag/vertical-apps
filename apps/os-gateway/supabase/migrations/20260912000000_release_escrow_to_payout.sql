-- ==============================================================================
-- JAYEON OS — RELEASE ESCROW TO PAYOUT (issue #32 D-1/D-2 — ai/approved)
-- ==============================================================================
-- Business rules registered in issue #32 (comment 5633911851, confirmed by
-- skeptic turn 5638861224):
--   * D-1 "COMPLETED + 48 hours": escrow releases into the payout queue 48h
--     after the order reaches terminal COMPLETED state, unless an active
--     dispute holds it. (No DELIVERED state exists in this repo — the
--     orders_status_allowed vocabulary anchors to COMPLETED.)
--   * D-2 "Risk-Gated Automation": below a caller-supplied threshold
--     (default 1,00,00,000 paise = INR 1,00,000, env
--     PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE) to established farmers (>= 3
--     completed paid orders) payouts enter as PENDING and drain via the
--     PR #37 queue; above threshold or new farmers they enter as
--     HELD_FOR_REVIEW and require an admin approve/reject.
--
-- F-1 companion (issue #32 comment 5641607859): the webhook's escrow-hold
-- write targeted wallet_ledgers columns that do not exist (silent no-op
-- since inception). The hold record now lives in escrow_ledger as ONE
-- ESCROW_HOLD row per order (written by the webhook fix in this PR);
-- release amounts are ALWAYS aggregated from order_items x price_locked —
-- order_items is the system of record, hold rows are the capture-time
-- audit trail.
--
-- Idempotent + forward-only. Re-runnable on existing DBs.
-- Migration is mirrored byte-identical in apps/os-gateway/supabase/migrations/.

-- ─── 1. orders.completed_at — the D-1 clock ──────────────────────────────────
-- Trigger-written on the COMPLETED transition (robust to ANY writer: admin
-- dashboard, ambassador dashboard, future RPCs). Forward-only: COALESCE
-- preserves an existing stamp. updated_at is NOT a substitute — any update
-- refreshes it.
ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

-- Backfill for already-COMPLETED orders: updated_at is the best available
-- approximation of the terminal transition for legacy rows (documented
-- approximation, runs exactly once — guarded by completed_at IS NULL).
UPDATE public.orders
SET completed_at = updated_at
WHERE
  status = 'COMPLETED'
  AND completed_at IS NULL;

CREATE OR REPLACE FUNCTION public.set_orders_completed_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = 'COMPLETED' THEN
        -- Forward-only: preserve an existing stamp across any writer
        -- (admin dashboard, ambassador dashboard, future RPCs).
        IF TG_OP = 'INSERT' THEN
            NEW.completed_at := COALESCE(NEW.completed_at, NOW());
        ELSE
            NEW.completed_at := COALESCE(NEW.completed_at, OLD.completed_at, NOW());
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        -- Non-terminal transition: preserve any prior stamp (forward-only).
        NEW.completed_at := COALESCE(NEW.completed_at, OLD.completed_at);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_completed_at ON public.orders;
CREATE TRIGGER trg_orders_completed_at
BEFORE INSERT OR UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.set_orders_completed_at();

-- ─── 2. payouts.order_id — release idempotency key ──────────────────────────
-- Composite (order_id, farmer_id) because one order can span multiple
-- farmers (order_items -> products.farmer_id). Partial: pre-#37 manual
-- payouts rows (if any) with NULL order_id are exempt.
ALTER TABLE public.payouts
ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders (id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payouts_order_farmer
ON public.payouts (order_id, farmer_id)
WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payouts_order
ON public.payouts (order_id)
WHERE order_id IS NOT NULL;

-- ─── 3. Status vocabulary + HELD_FOR_REVIEW (D-2 gate) ──────────────────────
-- DO-block drop/re-add per the 20260911000000 precedent (the inline CHECK
-- from 20260823000000 carries an auto-generated name; drop by catalog
-- lookup, not by name).
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  FOR v_constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_attribute att
      ON att.attrelid = con.conrelid
     AND att.attnum = ANY (con.conkey)
    WHERE con.conrelid = 'public.payouts'::regclass
      AND con.contype = 'c'
      AND att.attname = 'status'
  LOOP
    EXECUTE format('ALTER TABLE public.payouts DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END
$$;

ALTER TABLE public.payouts
ADD CONSTRAINT payouts_status_allowed
CHECK (status IN (
  'PENDING', 'PROCESSING', 'PROCESSED', 'FAILED',
  'HELD_FOR_COMPLIANCE', 'HELD_FOR_REVIEW'
));

-- ─── 4. escrow_ledger release audit trail + scan indexes ────────────────────
-- ESCROW_RELEASE rows: one per released order, DB-layer backstop against
-- double-release regardless of which code path attempts it (C-4 precedent:
-- partial UNIQUE mirrors uq_tcs_log_payout_id from 20260911000000).
CREATE UNIQUE INDEX IF NOT EXISTS uq_escrow_release_per_order
ON public.escrow_ledger (order_id)
WHERE type = 'ESCROW_RELEASE';

-- Scan support: unreleased holds + pending holds of refunded orders
-- (housekeeping flip targets).
CREATE INDEX IF NOT EXISTS idx_escrow_hold_pending
ON public.escrow_ledger (order_id)
WHERE type = 'ESCROW_HOLD' AND status = 'PENDING';

-- ─── 5. Scan RPC: which orders are releaseable right now? ───────────────────
-- D-1 gate: COMPLETED + completed_at older than 48h + payment_status PAID
-- + no ACTIVE dispute (pending / under_investigation / escalated —
-- resolved_rejected resumes release on the next scan; resolved_refunded
-- is excluded via payment_status). Idempotent: excludes orders that
-- already have an ESCROW_RELEASE row or any payouts row.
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
      AND o.payment_status = 'PAID'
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

-- ─── 6. Release RPC: one order, one transaction ─────────────────────────────
-- Rechecks every D-1 guard INSIDE the transaction (FOR UPDATE on the order
-- row serializes concurrent releases), aggregates per-farmer amounts from
-- order_items x price_locked (ROUND once per farmer — quantity is
-- NUMERIC(10,2), payouts.amount is BIGINT paise), applies the D-2 gate,
-- inserts payouts rows, writes the ESCROW_RELEASE audit row
-- (ON CONFLICT DO NOTHING — partial-index target), and flips any
-- ESCROW_HOLD row PENDING -> RELEASED (F-1 audit chain; absent hold rows
-- for legacy orders are fine — self-healing, no hard dependency).
--
-- Returns JSONB: { order_id, released: bool, farmers: [{farmer_id, amount,
-- status}], reason? }. released=false + reason explains every refusal
-- (fail-loud for the route to log).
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

    IF v_order.payment_status <> 'PAID' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'payment_status_not_paid');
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
    -- flip the capture-time hold row when present. A webhook retry can
    -- insert a hold row AFTER release ran (out-of-order delivery); the
    -- replay path must still repair it.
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

        -- D-2 gate: established = >= 3 distinct completed paid orders
        -- containing this farmer's items. The order being released is
        -- COMPLETED + PAID by the guards above, so it counts toward the 3.
        SELECT COUNT(DISTINCT o.id) >= 3
          INTO v_established
          FROM public.orders o
          JOIN public.order_items oi2 ON oi2.order_id = o.id
          JOIN public.products p2 ON p2.id = oi2.product_id
         WHERE p2.farmer_id = v_farmer.farmer_id
           AND o.status = 'COMPLETED'
           AND o.payment_status = 'PAID';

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

-- ─── 7. Housekeeping RPC: refunded orders' hold rows ────────────────────────
-- Truth repair for the F-1 era: once payment_status='REFUNDED', the money
-- went back to the buyer — the hold must not read PENDING forever.
-- Idempotent (status guard); returns the number of rows flipped.
CREATE OR REPLACE FUNCTION public.mark_holds_of_refunded_orders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_count INTEGER;
BEGIN
    UPDATE public.escrow_ledger e
       SET status = 'REFUNDED',
           processed_at = NOW(),
           updated_at = NOW()
     WHERE e.type = 'ESCROW_HOLD'
       AND e.status = 'PENDING'
       AND EXISTS (
           SELECT 1 FROM public.orders o
           WHERE o.id = e.order_id
             AND o.payment_status = 'REFUNDED'
       );

    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_holds_of_refunded_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_holds_of_refunded_orders() TO service_role;
