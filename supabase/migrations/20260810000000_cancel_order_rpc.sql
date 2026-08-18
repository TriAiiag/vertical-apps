-- Migration: cancel_order_and_restore_stock RPC
-- Called by: api/orders/[id]/cancel/route.ts
-- Purpose: Atomically cancel an order, restore stock, and release coupon in one transaction.

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS coupon_code TEXT;

CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_stock(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon_code TEXT;
  v_status      TEXT;
BEGIN
  -- 1. Cancel order — guard against terminal states
  UPDATE public.orders
  SET status = 'CANCELLED', cancelled_at = NOW()
  WHERE id = p_order_id
    AND status NOT IN ('CANCELLED', 'DELIVERED', 'REFUNDED')
  RETURNING status, coupon_code INTO v_status, v_coupon_code;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'order_not_cancellable');
  END IF;

  -- 2. Restore available_quantity atomically
  UPDATE public.products p
  SET available_quantity = p.available_quantity + oi.quantity
  FROM public.order_items oi
  WHERE oi.order_id = p_order_id
    AND oi.product_id = p.id;

  -- 3. Release coupon burn (prevent double-use on retry)
  IF v_coupon_code IS NOT NULL THEN
    UPDATE public.coupons
    SET current_uses = GREATEST(current_uses - 1, 0)
    WHERE code = v_coupon_code;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_order_and_restore_stock(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID) TO service_role, authenticated;
