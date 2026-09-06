-- Migration: cancel_order / refund state-contract alignment
-- Round: 7 (independent verification auditor, SKJNR)
-- Fixes: vocabulary drift between the DB CHECK constraints, the
--        cancel_order_and_restore_stock RPC, the gateway routes, and the
--        shared-logic OrderStatus enum.
--
-- Defects closed (see REVIEW-NOTES-ROUND7-CANCEL-REFUND-STATE-CONTRACT.md):
--   D1: orders.status CHECK lacked 'IN_VERIFICATION' (app enum expects it).
--   D2: cancel RPC guards compared phantom statuses:
--       20260810000000 used 'DELIVERED'/'REFUNDED' (neither is an
--       orders.status value; 'REFUNDED' belongs to payment_status) and
--       omitted 'COMPLETED'/'OUT_FOR_DELIVERY';
--       20260818100004 used phantom 'PENDING'.
--   D3: cancel RPC is SECURITY DEFINER, granted EXECUTE to authenticated,
--       with no ownership check -> direct PostgREST IDOR.
--   D4: orders.payment_status CHECK lacked 'REFUND_INITIATED'; the admin
--       refund route's optimistic-lock UPDATE violates the constraint on
--       every call (refund flow dead end-to-end).

-- 1. Canonical orders.status vocabulary ---------------------------------
--    init schema: PENDING_HARVEST, HARVESTED, OUT_FOR_DELIVERY, COMPLETED,
--    CANCELLED. The app contract (shared-logic OrderStatus enum, customer
--    timeline, OrdersTab cancellable set) adds IN_VERIFICATION between
--    PENDING_HARVEST and HARVESTED. Align the DB to the app vocabulary.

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
      AND att.attname = 'status'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END
$$;

ALTER TABLE public.orders
ADD CONSTRAINT orders_status_allowed
CHECK (status IN (
  'PENDING_HARVEST', 'IN_VERIFICATION', 'HARVESTED',
  'OUT_FOR_DELIVERY', 'COMPLETED', 'CANCELLED'
));

-- 2. Canonical orders.payment_status vocabulary -------------------------
--    Adds REFUND_INITIATED: the two-phase refund lock written by
--    api/admin/orders/[id]/refund (PAID -> REFUND_INITIATED -> REFUNDED
--    via cron/process-refunds). Without it every refund attempt fails the
--    CHECK and surfaces as a misleading 409.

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
  'FAILED', 'REFUNDED', 'REFUND_INITIATED'
));

-- 3. Columns required by the cancel contract (idempotent re-assert) -----
ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS coupon_code TEXT;

-- 4. Canonical cancel_order_and_restore_stock ---------------------------
--    Replaces BOTH prior definitions (20260810000000 and the shadowing
--    20260818100004). Guarantees:
--    a. Cancellable whitelist: exactly the set the customer UI renders
--       the Cancel button for (PENDING_HARVEST, IN_VERIFICATION). Once
--       HARVESTED, cancellation requires the support/refund flow.
--    b. Ownership: service role (auth.uid() IS NULL) passes; any
--       authenticated session must own the order via customers.user_id.
--       Foreign callers get an opaque order_not_found (anti-enumeration).
--    c. Atomic stock restore + coupon release preserved.

CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_stock(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_status   TEXT;
  v_coupon   TEXT;
  v_owner    BOOLEAN;
BEGIN
  SELECT o.status,
         o.coupon_code,
         (v_auth_uid IS NULL
          OR o.customer_id IN (
            SELECT c.id
            FROM public.customers c
            WHERE c.user_id = v_auth_uid
          ))
    INTO v_status, v_coupon, v_owner
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_owner THEN
    RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_found');
  END IF;

  IF v_status NOT IN ('PENDING_HARVEST', 'IN_VERIFICATION') THEN
    RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_cancellable');
  END IF;

  UPDATE public.orders
  SET status = 'CANCELLED',
      cancelled_at = NOW()
  WHERE id = p_order_id;

  UPDATE public.products p
  SET available_quantity = p.available_quantity + oi.quantity
  FROM public.order_items oi
  WHERE oi.order_id = p_order_id
    AND oi.product_id = p.id;

  IF v_coupon IS NOT NULL THEN
    UPDATE public.coupons
    SET current_uses = GREATEST(current_uses - 1, 0)
    WHERE code = v_coupon;
  END IF;

  RETURN jsonb_build_object('success', TRUE);
END;
$$;

-- 5. Least privilege: the RPC is only called by the gateway route via
--    the service-role client. Closing the direct PostgREST surface.
REVOKE ALL ON FUNCTION public.cancel_order_and_restore_stock(UUID)
FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID)
TO service_role;
