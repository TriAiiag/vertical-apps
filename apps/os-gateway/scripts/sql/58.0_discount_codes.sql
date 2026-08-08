-- Jayeon OS: Discount Codes (v58.0)
CREATE TABLE IF NOT EXISTS discount_codes (
    code TEXT PRIMARY KEY,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
    discount_value DECIMAL(10,2) NOT NULL,
    min_order_value DECIMAL(10,2) DEFAULT 0,
    max_uses INTEGER,
    current_uses INTEGER DEFAULT 0,
    expires_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS discount_code_uses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code TEXT REFERENCES discount_codes(code),
    order_id UUID NOT NULL,
    customer_phone TEXT NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION validate_discount(p_code TEXT, p_order_total DECIMAL)
RETURNS JSONB AS $$
DECLARE
    v_discount discount_codes%ROWTYPE;
    v_discount_amount DECIMAL(10,2);
BEGIN
    SELECT * INTO v_discount FROM discount_codes WHERE code = p_code AND is_active = true;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'Invalid or inactive code');
    END IF;
    
    IF v_discount.expires_at IS NOT NULL AND v_discount.expires_at < NOW() THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'Code expired');
    END IF;
    
    IF v_discount.max_uses IS NOT NULL AND v_discount.current_uses >= v_discount.max_uses THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'Code max uses reached');
    END IF;
    
    IF p_order_total < v_discount.min_order_value THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'Minimum order value not met');
    END IF;
    
    IF v_discount.discount_type = 'percentage' THEN
        v_discount_amount := ROUND((p_order_total * (v_discount.discount_value / 100))::numeric, 2);
    ELSE
        v_discount_amount := v_discount.discount_value;
    END IF;
    
    IF v_discount_amount > p_order_total THEN
        v_discount_amount := p_order_total;
    END IF;
    
    RETURN jsonb_build_object('valid', true, 'discount_amount', v_discount_amount);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


CREATE OR REPLACE FUNCTION process_checkout(
    p_customer_name TEXT,
    p_customer_phone TEXT,
    p_customer_address TEXT,
    p_total_amount NUMERIC,
    p_farmer_tip NUMERIC,
    p_razorpay_order_id TEXT,
    p_request_ip TEXT,
    p_items JSONB,
    p_cluster_id UUID DEFAULT NULL,
    p_payment_method TEXT DEFAULT 'RAZORPAY',
    p_payment_status TEXT DEFAULT 'PENDING',
    p_idempotency_key TEXT DEFAULT NULL,
    p_discount_code TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_customer_id UUID;
    v_order_id UUID;
    v_item RECORD;
    v_available INTEGER;
    v_usual_order JSONB;
    v_discount discount_codes%ROWTYPE;
    v_discount_amount NUMERIC := 0;
    v_final_total NUMERIC := p_total_amount;
    v_cached_order_id UUID;
BEGIN
    IF p_idempotency_key IS NOT NULL THEN
        SELECT (response_body->>'orderId')::UUID INTO v_cached_order_id
        FROM checkout_idempotency WHERE key = p_idempotency_key;
        IF FOUND THEN
            RETURN v_cached_order_id;
        END IF;
    END IF;

    p_customer_phone := regexp_replace(p_customer_phone, '\s+', '', 'g');
    
    SELECT jsonb_agg(name) INTO v_usual_order 
    FROM (SELECT name FROM jsonb_to_recordset(p_items) AS x(name TEXT) LIMIT 3) AS t;

    INSERT INTO customers (
        name, phone, area, address, status, usual_order, notes, last_ordered_at
    )
    VALUES (
        p_customer_name, p_customer_phone, substring(p_customer_address, 1, 100), p_customer_address, 'active', v_usual_order, 'Auto-added from first checkout (Atomic RPC)', NOW()
    )
    ON CONFLICT (phone) DO UPDATE
    SET name = EXCLUDED.name, address = EXCLUDED.address, area = EXCLUDED.area, last_ordered_at = EXCLUDED.last_ordered_at
    RETURNING id INTO v_customer_id;

    -- Handle discount code if provided
    IF p_discount_code IS NOT NULL THEN
        SELECT * INTO v_discount FROM discount_codes WHERE code = p_discount_code AND is_active = true FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid or inactive discount code';
        END IF;
        IF v_discount.expires_at IS NOT NULL AND v_discount.expires_at < NOW() THEN
            RAISE EXCEPTION 'Discount code expired';
        END IF;
        IF v_discount.max_uses IS NOT NULL AND v_discount.current_uses >= v_discount.max_uses THEN
            RAISE EXCEPTION 'Discount code max uses reached';
        END IF;
        IF p_total_amount < v_discount.min_order_value THEN
            RAISE EXCEPTION 'Minimum order value not met for discount';
        END IF;
        
        IF v_discount.discount_type = 'percentage' THEN
            v_discount_amount := ROUND((p_total_amount * (v_discount.discount_value / 100))::numeric, 2);
        ELSE
            v_discount_amount := v_discount.discount_value;
        END IF;
        
        IF v_discount_amount > p_total_amount THEN
            v_discount_amount := p_total_amount;
        END IF;
        
        v_final_total := p_total_amount - v_discount_amount;
        
        -- current_uses increment removed (managed by Saga on payment success)
    END IF;

    PERFORM id FROM products
    WHERE id IN (
        SELECT (item->>'product_id')::UUID 
        FROM jsonb_array_elements(p_items) AS item
        WHERE item->>'product_id' IS NOT NULL
    )
    ORDER BY id FOR UPDATE;

    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(product_id UUID, quantity NUMERIC, price_locked NUMERIC)
    LOOP
        IF v_item.product_id IS NOT NULL THEN
            SELECT available_quantity INTO v_available
            FROM products WHERE id = v_item.product_id;

            IF v_available IS NULL OR v_available < v_item.quantity THEN
                RAISE EXCEPTION 'Insufficient stock for product %', v_item.product_id 
                USING ERRCODE = 'P0001', DETAIL = 'OOS01', HINT = v_item.product_id::text;
            END IF;

            UPDATE products SET available_quantity = available_quantity - v_item.quantity WHERE id = v_item.product_id;
        END IF;
    END LOOP;

    INSERT INTO orders (
        customer_id, total_amount, farmer_tip, status, delivery_type, customer_phone, customer_name, customer_address, request_ip, razorpay_order_id, payment_status, payment_method
    )
    VALUES (
        v_customer_id, v_final_total, p_farmer_tip, 'AWAITING_PAYMENT', 'HOME_DELIVERY', p_customer_phone, p_customer_name, p_customer_address, p_request_ip, p_razorpay_order_id, p_payment_status, p_payment_method
    )
    RETURNING id INTO v_order_id;

    IF p_discount_code IS NOT NULL THEN
        INSERT INTO discount_code_uses (code, order_id, customer_phone) VALUES (p_discount_code, v_order_id, p_customer_phone);
    END IF;

    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(product_id UUID, quantity NUMERIC, price_locked NUMERIC)
    LOOP
        INSERT INTO order_items (order_id, product_id, quantity, price_locked)
        VALUES (v_order_id, v_item.product_id, v_item.quantity, v_item.price_locked);
    END LOOP;

    IF p_cluster_id IS NOT NULL THEN
        INSERT INTO group_buy_orders (order_id, cluster_id, payment_status)
        VALUES (v_order_id, p_cluster_id, 'Escrow');
    END IF;
    
    IF p_idempotency_key IS NOT NULL THEN
        INSERT INTO checkout_idempotency (key, response_body, status_code) 
        VALUES (p_idempotency_key, jsonb_build_object('orderId', v_order_id), 200)
        ON CONFLICT (key) DO UPDATE SET response_body = EXCLUDED.response_body;
    END IF;

    RETURN v_order_id;
END;
$$;
