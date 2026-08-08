-- Jayeon OS: Cancel Order RPC (v60.0)
CREATE OR REPLACE FUNCTION cancel_order_and_restore_stock(p_order_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_order orders%ROWTYPE;
    v_item RECORD;
BEGIN
    SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Order not found');
    END IF;
    
    IF v_order.status != 'PENDING_HARVEST' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Order cannot be cancelled in current state: ' || v_order.status);
    END IF;
    
    UPDATE orders SET status = 'CANCELLED' WHERE id = p_order_id;
    
    FOR v_item IN SELECT product_id, quantity FROM order_items WHERE order_id = p_order_id ORDER BY product_id
    LOOP
        UPDATE products SET available_quantity = available_quantity + v_item.quantity WHERE id = v_item.product_id;
    END LOOP;
    
    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
