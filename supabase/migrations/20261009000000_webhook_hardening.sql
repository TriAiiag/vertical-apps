-- 20261009000000_webhook_hardening.sql
-- Issue #89 (R1/R2/R3/R4/R5, S1-S4) — webhook state-machine hardening,
-- migration-first per the fix blueprint (issue #89 comment 6082644499).
--
-- Live-DB ground truth (Z probes, 2026-10-09):
--   - webhook_events EXISTS on live (shape: id, event_id, event_type,
--     payload, processed_at) but NO migration in the chain declares it
--     (R5 drift: fresh replays silently lose event idempotency).
--   - webhook_dead_letter does NOT exist anywhere (R4 phantom: the route's
--     catch-block insert has always failed).
--   - coupon_reservations + orders.coupon_reservation_id do NOT exist on
--     live (20260807000000 never applied): checkout's reservation insert
--     fails on live today and payment-verify must keep the column out of
--     its select (r89 P2). Prerequisite noted in section 2; the ALTER
--     (gate-safe, no duplicate CREATE TABLE) converges the orders side.
--   - orders.razorpay_order_id has 0 duplicates on live (unique index safe).
--
-- Everything here is IF NOT EXISTS / DO-block-guarded: safe to run on live
-- AND on fresh replays from the chain.

-- ─── 1. Event idempotency tables (R3/R4/R5) ────────────────────────────────

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT NOT NULL,
  event_type TEXT,
  payload JSONB,
  processed_at TIMESTAMPTZ DEFAULT NOW()
);

-- The route's 23505 handling implies UNIQUE(event_id); add it idempotently
-- (Postgres has no ADD CONSTRAINT IF NOT EXISTS).
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'uq_webhook_events_event_id'
           AND conrelid = 'public.webhook_events'::regclass
    ) THEN
        ALTER TABLE public.webhook_events
            ADD CONSTRAINT uq_webhook_events_event_id UNIQUE (event_id);
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_webhook_events_event_type
ON public.webhook_events (event_type);

CREATE TABLE IF NOT EXISTS public.webhook_dead_letter (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT NOT NULL,
  event_type TEXT,
  payload JSONB,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_dead_letter_event_id
ON public.webhook_dead_letter (event_id);

-- Deny-by-default for both tables: only the service-role client (which
-- bypasses RLS) may touch them. No anon/authenticated policies.
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_dead_letter ENABLE ROW LEVEL SECURITY;

-- ─── 2. Drift repair prerequisite (R2): orders.coupon_reservation_id ─────
-- The coupon_saga fix requires orders.coupon_reservation_id and the
-- coupon_reservations table. The table itself is declared ONCE, in
-- 20260807000000_coupon_reservations.sql (L0-Gate-5 forbids duplicate
-- CREATE TABLE) — on live that migration is UNAPPLIED (verified 2026-10-09:
-- table absent, checkout's reservation insert fails). APPLY ORDER on live:
--   20260807000000 FIRST (idempotent), then this file.
-- The ALTER below is kept (ADD COLUMN IF NOT EXISTS) so the orders-side
-- linkage converges even if the two files land in one batch.

ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_reservation_id UUID REFERENCES coupon_reservations (id) ON DELETE SET NULL;

-- One Razorpay order ↔ one local order (the webhook's .single() lookups
-- assume it; 0 duplicates verified on live 2026-10-09).
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_razorpay_order_id
ON public.orders (razorpay_order_id)
WHERE razorpay_order_id IS NOT NULL;

-- ─── 3. fail_order_and_release_inventory (R1: transactional failed-branch) ─
-- Replaces the route's read→loop-release_inventory→unguarded-UPDATE dance
-- with ONE transaction: guard + transition + stock restore + coupon expiry.
-- Outcomes (fail-loud for the route):
--   failed            — won the PENDING→FAILED/CANCELLED transition, stock
--                       restored, coupon reservation expired (exactly once)
--   already_terminal  — payment_status was PAID/FAILED/REFUNDED: duplicate or
--                       late delivery; NO state change, NO restore (returns
--                       the observed payment_status so the route can alert
--                       on the money-captured case)
--   already_cancelled — status CANCELLED via another path (expiry sweep /
--                       user cancel) which already restored stock: only the
--                       payment_status hygiene flip PENDING→FAILED happens,
--                       NO second restore (blind-increment inflation, R1)
--   order_not_found   — success=false, route acknowledges to stop redelivery

CREATE OR REPLACE FUNCTION public.fail_order_and_release_inventory(
  p_razorpay_order_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order RECORD;
BEGIN
    -- Row lock serializes this transition against concurrent captured /
    -- payment-verify / refund transitions on the same order.
    SELECT o.id, o.status, o.payment_status, o.coupon_reservation_id
      INTO v_order
      FROM public.orders o
     WHERE o.razorpay_order_id = p_razorpay_order_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_found');
    END IF;

    IF v_order.payment_status <> 'PENDING' THEN
        RETURN jsonb_build_object(
            'success', TRUE,
            'outcome', 'already_terminal',
            'payment_status', v_order.payment_status
        );
    END IF;

    IF v_order.status = 'CANCELLED' THEN
        -- Another path already cancelled (and restored stock for) this
        -- order. Flipping payment_status is safe hygiene; restoring stock
        -- again would inflate inventory.
        UPDATE public.orders
           SET payment_status = 'FAILED'
         WHERE id = v_order.id
           AND payment_status = 'PENDING';

        IF v_order.coupon_reservation_id IS NOT NULL THEN
            UPDATE public.coupon_reservations
               SET status = 'expired'
             WHERE id = v_order.coupon_reservation_id
               AND status = 'reserved';
        END IF;

        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_cancelled');
    END IF;

    UPDATE public.orders
       SET payment_status = 'FAILED',
           status         = 'CANCELLED',
           cancelled_at   = COALESCE(cancelled_at, NOW())
     WHERE id = v_order.id
       AND payment_status = 'PENDING'
       AND status <> 'CANCELLED';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_terminal');
    END IF;

    -- Stock restore: exactly once, in the same transaction as the flip.
    UPDATE public.products p
       SET available_quantity = p.available_quantity + oi.quantity
      FROM public.order_items oi
     WHERE oi.order_id = v_order.id
       AND oi.product_id = p.id;

    -- R2 failure leg: free the coupon capacity.
    IF v_order.coupon_reservation_id IS NOT NULL THEN
        UPDATE public.coupon_reservations
           SET status = 'expired'
         WHERE id = v_order.coupon_reservation_id
           AND status = 'reserved';
    END IF;

    RETURN jsonb_build_object('success', TRUE, 'outcome', 'failed');
END;
$$;

REVOKE ALL ON FUNCTION public.fail_order_and_release_inventory(TEXT)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_order_and_release_inventory(TEXT)
TO service_role;

-- ─── 4. commit_coupon_for_order (R2 success leg: atomic saga move 2) ───────
-- Replaces the read-modify-write on coupons.current_uses (lost-update race)
-- and makes the commit available to BOTH payment-verify and the webhook.

CREATE OR REPLACE FUNCTION public.commit_coupon_for_order(
  p_order_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reservation UUID;
    v_coupon      UUID;
BEGIN
    SELECT o.coupon_reservation_id
      INTO v_reservation
      FROM public.orders o
     WHERE o.id = p_order_id;

    IF v_reservation IS NULL THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'no_coupon');
    END IF;

    -- Only a 'reserved' row flips; 'used'/'expired' → idempotent no-op.
    UPDATE public.coupon_reservations
       SET status = 'used'
     WHERE id = v_reservation
       AND status = 'reserved'
    RETURNING coupon_id INTO v_coupon;

    IF v_coupon IS NULL THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_committed');
    END IF;

    UPDATE public.coupons
       SET current_uses = COALESCE(current_uses, 0) + 1
     WHERE id = v_coupon;

    RETURN jsonb_build_object(
        'success', TRUE,
        'outcome', 'committed',
        'coupon_id', v_coupon
    );
END;
$$;

REVOKE ALL ON FUNCTION public.commit_coupon_for_order(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_coupon_for_order(UUID)
TO service_role;

-- ─── 5. mark_order_refunded (S4: refund.processed handler) ─────────────────
-- Guarded PAID → REFUNDED flip keyed by the payment id, then flips any
-- PENDING ESCROW_HOLD to REFUNDED (same semantics as
-- mark_holds_of_refunded_orders, but for one order, transactionally).

CREATE OR REPLACE FUNCTION public.mark_order_refunded(
  p_razorpay_payment_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order_id UUID;
BEGIN
    UPDATE public.orders
       SET payment_status = 'REFUNDED'
     WHERE razorpay_payment_id = p_razorpay_payment_id
       AND payment_status = 'PAID'
    RETURNING id INTO v_order_id;

    IF v_order_id IS NULL THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'not_refundable');
    END IF;

    UPDATE public.escrow_ledger
       SET status = 'REFUNDED',
           processed_at = NOW(),
           updated_at = NOW()
     WHERE order_id = v_order_id
       AND type = 'ESCROW_HOLD'
       AND status = 'PENDING';

    RETURN jsonb_build_object(
        'success', TRUE,
        'outcome', 'refunded',
        'order_id', v_order_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_order_refunded(TEXT)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_refunded(TEXT)
TO service_role;

-- ─── 7. Table-level REST lockdown (residue of PR #99, credited) ────────────
-- RLS is enabled with zero policies (deny-by-default for anon/authenticated
-- via PostgREST). These table-level REVOKEs add defense-in-depth: even a
-- future accidental permissive POLICY cannot expose the event/DLQ payload
-- tables through the REST surface. Only service_role (bypasses RLS) retains
-- access, via explicit GRANT. Credit: PR #99 (SKJNR) — superseded by this
-- migration's transactional-RPC design, hardening retained.

REVOKE ALL ON PUBLIC.webhook_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON PUBLIC.webhook_dead_letter FROM PUBLIC, anon, authenticated;
GRANT ALL ON PUBLIC.webhook_events TO service_role;
GRANT ALL ON PUBLIC.webhook_dead_letter TO service_role;
