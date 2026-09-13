-- ==============================================================================
-- JAYEON OS — EXPIRE UNPAID ORDERS RPC (GAP-6, P0 — issue #44 skeptic Turn 5
-- clearance: "Create the migration file with the expire_unpaid_orders
-- function. Verify it matches what the payment-expiry cron route expects.")
-- ==============================================================================
--
-- ORIGIN (why this was missing): legacy scripts/sql/39.0_payment_verify_status.sql
-- defined expire_unpaid_orders, and docs/consolidation/inventory.md row 33
-- claims it was consolidated into 20260818100002_consolidated_financial_
-- ledgers.sql — but no consolidated file ever carried it. The M-4 Phase-0
-- calibration run (2026-09-12) surfaced the absence: the payment-expiry cron
-- (M-1 fast lane, */15) calls rpcWithPolicy('expire_unpaid_orders', ...) and
-- every fresh/rebuilt environment failed red on the missing function.
--
-- VOCABULARY TRANSLATION (the legacy body is NOT portable verbatim):
--   legacy v39.0 literal      current state contract (20260826000000)
--   -----------------------   ------------------------------------------
--   status = 'AWAITING_'      (no such status — an unpaid order lives at
--   'PAYMENT'                   status = 'PENDING_HARVEST'; process_checkout
--                               writes it for BOTH payment methods)
--   payment_status='PENDING'   SAME literal — still the online-payment
--                               window marker (process_checkout CASE:
--                               COD -> 'COD_PENDING', else 'PENDING')
--   SET status=               SET status = 'CANCELLED' + payment_status =
--   'PAYMENT_EXPIRED'          'FAILED' (both in the current CHECK
--   SET payment_status=        vocabularies; a verbatim port would violate
--   'EXPIRED'                  orders_status_allowed / payment_status_allowed
--                               and, worse, the legacy SELECT would silently
--                               match zero rows — the round-10 false-green
--                               pattern redux)
--
-- CALL-SIGNATURE RECEIPT (verified against the route before writing):
--   apps/os-gateway/src/app/api/cron/payment-expiry/route.ts:16
--       rpcWithPolicy('expire_unpaid_orders', () =>
--           supabase.rpc('expire_unpaid_orders'))
--   → zero arguments, service-role admin client, error-only destructuring.
--   This function is zero-arg accordingly (claim_pending_refund /
--   mark_holds_of_refunded_orders precedent for cron RPCs).
--
-- DESIGN DECISIONS (each tied to in-tree evidence):
--   D1  Expiry window = 30 minutes (legacy comment + reservation TTL:
--       coupon_reservations.expires_at DEFAULT now()+30min — the two clocks
--       were designed to expire together).
--   D2  Target guard = payment_method 'RAZORPAY' AND payment_status 'PENDING'
--       AND status 'PENDING_HARVEST' AND created_at older than the window.
--       COD orders (COD_PENDING) never expire — payment is collected on
--       delivery. Orders already advanced past PENDING_HARVEST are left
--       alone (conservative: an unpaid order mid-harvest-flow is a flow
--       anomaly for the watchdog, not something to silently kill).
--   D3  Inventory restore = same mechanics as cancel_order_and_restore_
--       stock (products.available_quantity += quantity per order_items row);
--       checkout decremented it (process_checkout Step 4 / guest-checkout
--       line 310) so the restore is symmetric. Customer-cancelled orders
--       (status already CANCELLED) no longer match the guard — no double
--       restore, ever.
--   D4  Coupon reservation release (BEYOND the legacy script, disclosed):
--       checkout counts reservations .neq('status','expired') against
--       coupon.max_uses (checkout-service.ts) and NOTHING in the tree ever
--       sets 'expired' — an abandoned checkout would leak coupon capacity
--       forever. The reservation's own 30-min TTL aligns with this sweep, so
--       the order's death is the designed moment to flip it. Guarded by
--       status='reserved' → idempotent.
--   D5  Late-payment interplay already implemented app-side:
--       payment-verify optimistically locks .eq('payment_status','PENDING')
--       and answers 409 "Order may have expired" once this sweep has moved
--       the order off PENDING — fail-closed, no code change needed.
--
-- CONCURRENCY / IDEMPOTENCY: FOR UPDATE SKIP LOCKED per order (the
-- claim_pending_refund idiom) — overlapping cron passes and concurrent
-- customer cancels never double-process a row; a re-run is a no-op because
-- expired orders no longer match the guard. Returns the count of orders
-- expired this pass (mark_holds_of_refunded_orders INTEGER precedent).
--
-- Idempotent + forward-only. Re-runnable on existing DBs.
-- Migration is mirrored byte-identical in apps/os-gateway/supabase/migrations/.

-- ─── 1. The expiry sweep RPC ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.expire_unpaid_orders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order RECORD;
    v_item  RECORD;
    v_count INTEGER := 0;
BEGIN
    -- Target set per the CURRENT state contract (see header D2):
    -- online-payment orders that never left the creation state inside the
    -- 30-minute payment window (the same TTL coupon_reservations carries).
    FOR v_order IN
        SELECT o.id, o.coupon_reservation_id
        FROM public.orders o
        WHERE o.payment_method = 'RAZORPAY'
          AND o.payment_status = 'PENDING'
          AND o.status = 'PENDING_HARVEST'
          AND o.created_at < NOW() - INTERVAL '30 minutes'
        FOR UPDATE SKIP LOCKED
    LOOP
        -- Restore reserved inventory (cancel_order_and_restore_stock
        -- mechanics — see header D3).
        FOR v_item IN
            SELECT product_id, quantity
            FROM public.order_items
            WHERE order_id = v_order.id
              AND product_id IS NOT NULL
        LOOP
            UPDATE public.products
            SET available_quantity = available_quantity + v_item.quantity,
                updated_at = NOW()
            WHERE id = v_item.product_id;
        END LOOP;

        -- Kill the order in-vocabulary: CANCELLED + FAILED (header
        -- VOCABULARY TRANSLATION). Moving payment_status off 'PENDING' is
        -- what makes a late payment-verify fail cleanly with 409 (D5).
        UPDATE public.orders
        SET status = 'CANCELLED',
            payment_status = 'FAILED',
            updated_at = NOW()
        WHERE id = v_order.id;

        -- Release the coupon reservation the abandoned checkout holds
        -- (header D4; status guard keeps it idempotent).
        IF v_order.coupon_reservation_id IS NOT NULL THEN
            UPDATE public.coupon_reservations
            SET status = 'expired'
            WHERE id = v_order.coupon_reservation_id
              AND status = 'reserved';
        END IF;

        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.expire_unpaid_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_orders() TO service_role;

COMMENT ON FUNCTION public.expire_unpaid_orders() IS
'Payment-expiry sweep (M-1 fast lane, */15): expires RAZORPAY orders still PENDING_HARVEST+PENDING after 30 minutes — restores reserved inventory, releases the coupon reservation, flips the order to CANCELLED+FAILED. Idempotent; FOR UPDATE SKIP LOCKED.';
