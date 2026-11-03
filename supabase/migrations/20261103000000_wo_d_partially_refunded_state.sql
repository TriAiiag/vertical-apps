-- ==============================================================================
-- JAYEON OS — WO-D Gap D/E: PARTIALLY_REFUNDED payment state (issue #103, r228)
-- ==============================================================================
-- Defect (byte-verified at main @ 3199314):
--   * The admin refund route accepts an optional `amount` for PARTIAL refunds
--     (bounded by order.total_amount), and process-refunds executes that
--     partial amount against Razorpay — but then stamps payment_status =
--     'REFUNDED' unconditionally. A partially refunded order was recorded as
--     FULLY refunded: a money-state lie on a production surface.
--   * 'PARTIALLY_REFUNDED' existed in NO CHECK constraint (Gap E, r213-era
--     register) — the state had no legal home.
--
-- Design (r228 logic phase, adversarially settled):
--   * PARTIALLY_REFUNDED is TERMINAL under the one-refund-per-order contract:
--     uniq_order_refund (20261026010000) permits exactly ONE ESCROW_REFUND row
--     per order, DB-enforced. Relaxing it would re-open the double-queue
--     window F-3.2 closed; a second adjustment rides the dispute flow.
--     (Rejected branch: multiple partials — index must stay.)
--   * PARTIALLY_REFUNDED orders are EXCLUDED from auto-release
--     (find_releaseable_orders only admits PAID / COD_PAID). Rationale:
--     release_escrow_for_order aggregates FULL order_items value; releasing a
--     partially refunded order would overpay the farmer by the refunded
--     portion. Money-safe default: block, route to manual resolution.
--     Named residual (future WO): net-of-refunds release.
--   * mark_holds_of_refunded_orders intentionally does NOT flip holds for
--     PARTIALLY_REFUNDED: the un-refunded remainder is still held, awaiting
--     manual resolution. PENDING is the honest ledger state for it.
--
-- Constraint swap follows the 20260912000000 §3 house pattern: drop by
-- catalog lookup (the inline CHECK from 20260827000001 carries an
-- auto-generated name), re-add with the full 8-value vocabulary.
-- Idempotent + forward-only. Mirrored byte-identical in
-- apps/os-gateway/supabase/migrations/.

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
    WHERE con.conrelid = 'public.orders'::regclass
      AND con.contype = 'c'
      AND att.attname = 'payment_status'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END
$$;

ALTER TABLE public.orders
ADD CONSTRAINT orders_payment_status_allowed
CHECK (payment_status IN (
  'COD_PENDING', 'COD_PAID', 'PENDING', 'PAID',
  'FAILED', 'REFUNDED', 'REFUND_INITIATED', 'PARTIALLY_REFUNDED'
));
