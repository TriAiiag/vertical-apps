-- Jayeone OS: Payment Verification Status & Cleanup (v39.0)
-- 1. Create cleanup function for expired unpaid orders
CREATE OR REPLACE FUNCTION expire_unpaid_orders()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_order RECORD;
    v_item  RECORD;
BEGIN
    -- Find orders stuck in AWAITING_PAYMENT for more than 30 minutes.
    -- FOR UPDATE SKIP LOCKED prevents concurrent cron runs from
    -- processing the same order twice (no double inventory restoration).
    FOR v_order IN
        SELECT id FROM orders
        WHERE payment_status = 'PENDING'
          AND status = 'AWAITING_PAYMENT'
          AND created_at < NOW() - INTERVAL '30 minutes'
        FOR UPDATE SKIP LOCKED
    LOOP
        -- Restore inventory for each line item
        FOR v_item IN
            SELECT product_id, quantity FROM order_items
            WHERE order_id = v_order.id
              AND product_id IS NOT NULL
        LOOP
            UPDATE products
            SET available_quantity = available_quantity + v_item.quantity
            WHERE id = v_item.product_id;
        END LOOP;

        -- Cancel the order
        UPDATE orders
        SET status = 'PAYMENT_EXPIRED',
            payment_status = 'EXPIRED'
        WHERE id = v_order.id;
    END LOOP;
END;
$$;

COMMENT ON FUNCTION expire_unpaid_orders() IS 
  'Called by cron every 30min to clean up orders stuck in AWAITING_PAYMENT.';
