-- Jayeone OS: Atomic Checkout Transaction (v21.0)
-- This migration wraps the entire checkout flow into a single database-side transaction.
-- It ensures that inventory reservation, order creation, and line items are all-or-nothing.

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT p.oid, pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'process_checkout'
    ) LOOP
        EXECUTE 'DROP FUNCTION IF EXISTS public.process_checkout(' || r.args || ') CASCADE;';
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION process_checkout(
    p_customer_name TEXT,
    p_customer_phone TEXT,
    p_customer_address TEXT,
    p_total_amount NUMERIC,
    p_farmer_tip NUMERIC,
    p_razorpay_order_id TEXT,
    p_request_ip TEXT,
    p_items JSONB, -- Array of {product_id, quantity, price_locked}
    p_cluster_id UUID DEFAULT NULL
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
    v_rows_updated INTEGER;
BEGIN
    -- 1. UPSERT CUSTOMER
    p_customer_phone := regexp_replace(p_customer_phone, '\s+', '', 'g');
    
    -- Extract top 3 names for usual_order as per route.ts logic
    SELECT jsonb_agg(name) INTO v_usual_order 
    FROM (SELECT name FROM jsonb_to_recordset(p_items) AS x(name TEXT) LIMIT 3) AS t;

    INSERT INTO customers (
        name, 
        phone, 
        area, 
        address, 
        status, 
        usual_order, 
        notes, 
        last_ordered_at
    )
    VALUES (
        p_customer_name, 
        p_customer_phone, 
        substring(p_customer_address, 1, 100), 
        p_customer_address, 
        'active', 
        v_usual_order, 
        'Auto-added from first checkout (Atomic RPC)', 
        NOW()
    )
    ON CONFLICT (phone) DO UPDATE
    SET name = EXCLUDED.name,
        address = EXCLUDED.address,
        area = EXCLUDED.area,
        last_ordered_at = EXCLUDED.last_ordered_at
    RETURNING id INTO v_customer_id;

    -- 2. INVENTORY RESERVATION & VALIDATION
    -- Acquire all product row locks in ONE query, sorted by id to prevent deadlocks
    PERFORM id
    FROM products
    WHERE id IN (
        SELECT (item->>'product_id')::UUID 
        FROM jsonb_array_elements(p_items) AS item
        WHERE item->>'product_id' IS NOT NULL
    )
    ORDER BY id
    FOR UPDATE;

    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(product_id UUID, quantity NUMERIC, price_locked NUMERIC)
    LOOP
        IF v_item.product_id IS NOT NULL THEN
            IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
                RAISE EXCEPTION 'Invalid item quantity: %', v_item.quantity
                USING ERRCODE = 'P0001', DETAIL = 'INVALID_QTY';
            END IF;

            UPDATE products
            SET available_quantity = available_quantity - v_item.quantity
            WHERE id = v_item.product_id
              AND available_quantity >= v_item.quantity;

            GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
            IF v_rows_updated = 0 THEN
                RAISE EXCEPTION 'Insufficient stock for product %', v_item.product_id 
                USING ERRCODE = 'P0001', DETAIL = 'OOS01', HINT = v_item.product_id::text;
            END IF;
        END IF;
    END LOOP;

    -- 3. CREATE ORDER
    INSERT INTO orders (
        customer_id,
        total_amount,
        farmer_tip,
        status,
        delivery_type,
        customer_phone,
        customer_name,
        customer_address,
        request_ip,
        razorpay_order_id,
        payment_status
    )
    VALUES (
        v_customer_id,
        p_total_amount,
        p_farmer_tip,
        'AWAITING_PAYMENT',
        'HOME_DELIVERY',
        p_customer_phone,
        p_customer_name,
        p_customer_address,
        p_request_ip,
        p_razorpay_order_id,
        'PENDING'
    )
    RETURNING id INTO v_order_id;

    -- 4. CREATE ORDER ITEMS
    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(product_id UUID, quantity NUMERIC, price_locked NUMERIC)
    LOOP
        INSERT INTO order_items (
            order_id,
            product_id,
            quantity,
            price_locked
        )
        VALUES (
            v_order_id,
            v_item.product_id,
            v_item.quantity,
            v_item.price_locked
        );
    END LOOP;

    -- 5. HANDLE GROUP BUY CLUSTER (If provided)
    IF p_cluster_id IS NOT NULL THEN
        INSERT INTO group_buy_orders (
            order_id,
            cluster_id,
            payment_status
        )
        VALUES (
            v_order_id,
            p_cluster_id,
            'Escrow'
        );
    END IF;

    RETURN v_order_id;

EXCEPTION
    WHEN OTHERS THEN
        RAISE;
END;
$$;

-- Security Hardening: Revoke execute from public/anon and grant to authenticated & service_role
REVOKE EXECUTE ON FUNCTION process_checkout(TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, JSONB, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION process_checkout(TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, JSONB, UUID) TO authenticated, service_role;
