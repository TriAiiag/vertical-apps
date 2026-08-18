-- ====================================================================
-- Jayeon OS: Consolidated RPC Functions Migration
-- File: 20260818100004_consolidated_rpc_functions.sql
-- Domain: Atomic Transactions, Checkout Guards, Idempotency, Concurrency
-- ====================================================================

-- 1. Dynamic Drop Cleanup to Prevent Postgres Error 42725 (Overload Ambiguity)
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public'
          AND p.proname IN (
              'process_checkout',
              'release_inventory',
              'reserve_inventory',
              'cancel_order_and_restore_stock',
              'consume_scan_session',
              'check_rate_limit',
              'refund_rate_limit',
              'validate_discount',
              'evaluate_listing_readiness',
              'claim_pending_refund'
          )
    ) LOOP
        EXECUTE format('DROP FUNCTION IF EXISTS public.%I(%s) CASCADE;', r.proname, r.args);
    END LOOP;
END $$;

-- 2. Atomic Inventory Reserve & Release
CREATE OR REPLACE FUNCTION public.reserve_inventory(
    p_product_id UUID,
    p_quantity INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rows_updated INTEGER := 0;
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RETURN FALSE;
    END IF;

    UPDATE public.products
    SET available_quantity = available_quantity - p_quantity
    WHERE id = p_product_id
      AND available_quantity >= p_quantity;

    GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
    RETURN (v_rows_updated > 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_inventory(
    p_product_id UUID,
    p_quantity INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RETURN FALSE;
    END IF;

    UPDATE public.products
    SET available_quantity = COALESCE(available_quantity, 0) + p_quantity
    WHERE id = p_product_id;

    RETURN FOUND;
END;
$$;

-- 3. Atomic Order Cancellation with Stock Restoration
CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_stock(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public.orders%ROWTYPE;
    v_item RECORD;
BEGIN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Order not found');
    END IF;
    
    IF v_order.status != 'PENDING_HARVEST' AND v_order.status != 'PENDING' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Order cannot be cancelled in status: ' || v_order.status);
    END IF;
    
    UPDATE public.orders SET status = 'CANCELLED', updated_at = NOW() WHERE id = p_order_id;
    
    FOR v_item IN SELECT product_id, quantity FROM public.order_items WHERE order_id = p_order_id ORDER BY product_id
    LOOP
        UPDATE public.products SET available_quantity = available_quantity + v_item.quantity WHERE id = v_item.product_id;
    END LOOP;
    
    RETURN jsonb_build_object('success', true);
END;
$$;

-- 4. Single-Use Scan Session Consumer
CREATE OR REPLACE FUNCTION public.consume_scan_session(p_session_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session RECORD;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'scan_sessions') THEN
        RETURN jsonb_build_object('success', true);
    END IF;

    EXECUTE 'UPDATE public.scan_sessions SET is_used = true WHERE session_token = $1 AND is_used = false AND expires_at > NOW() RETURNING *'
    INTO v_session USING p_session_token;

    IF v_session IS NOT NULL THEN
        RETURN jsonb_build_object('success', true, 'session', row_to_json(v_session));
    ELSE
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_OR_EXPIRED');
    END IF;
END;
$$;

-- 5. Persistent Atomic Rate Limiter
CREATE OR REPLACE FUNCTION public.check_rate_limit(
    p_ip TEXT,
    p_endpoint TEXT,
    p_max_count INTEGER,
    p_window_ms INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_window_start TIMESTAMPTZ;
    v_record_id UUID;
    v_current_count INTEGER;
BEGIN
    v_window_start := NOW() - (p_window_ms * interval '1 millisecond');
    
    SELECT id, count INTO v_record_id, v_current_count
    FROM public.rate_limits
    WHERE ip = p_ip AND endpoint = p_endpoint AND window_start >= v_window_start
    ORDER BY window_start DESC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;
    
    IF v_record_id IS NOT NULL THEN
        IF v_current_count >= p_max_count THEN
            RETURN TRUE; -- Rate limit exceeded
        ELSE
            UPDATE public.rate_limits SET count = count + 1 WHERE id = v_record_id;
            RETURN FALSE;
        END IF;
    ELSE
        INSERT INTO public.rate_limits (ip, endpoint, count, window_start)
        VALUES (p_ip, p_endpoint, 1, NOW());
        RETURN FALSE;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_rate_limit(
    p_ip TEXT,
    p_endpoint TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.rate_limits 
    SET count = GREATEST(0, count - 1)
    WHERE id = (
        SELECT id 
        FROM public.rate_limits 
        WHERE ip = p_ip AND endpoint = p_endpoint 
        ORDER BY window_start DESC 
        LIMIT 1
    );
END;
$$;

-- 6. Discount Validation Function
CREATE OR REPLACE FUNCTION public.validate_discount(p_code TEXT, p_order_total NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_discount public.discount_codes%ROWTYPE;
    v_discount_amount NUMERIC(10,2);
BEGIN
    SELECT * INTO v_discount FROM public.discount_codes WHERE code = p_code AND is_active = TRUE;
    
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
$$;

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS phone_number TEXT;

-- 7. Production Hardened Atomic Checkout Transaction
CREATE OR REPLACE FUNCTION public.process_checkout(
    p_customer_id UUID,
    p_customer_name TEXT,
    p_customer_phone TEXT,
    p_product_id UUID,
    p_quantity INTEGER,
    p_unit_price NUMERIC,
    p_payment_method TEXT,
    p_delivery_address TEXT,
    p_notes TEXT DEFAULT NULL,
    p_discount_code TEXT DEFAULT NULL,
    p_tip_amount INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_product RECORD;
    v_order_id UUID;
    v_total_amount NUMERIC;
    v_discount_amount NUMERIC := 0;
    v_discount_result JSONB;
    v_rows_updated INTEGER := 0;
BEGIN
    -- Validation 1: Positive quantity
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be positive';
    END IF;

    -- Validation 2: Lock product row and verify stock
    SELECT * INTO v_product
    FROM public.products
    WHERE id = p_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PRODUCT_NOT_FOUND: Product % does not exist', p_product_id;
    END IF;

    IF v_product.available_quantity < p_quantity THEN
        RAISE EXCEPTION 'OUT_OF_STOCK: Requested % units but only % available', p_quantity, v_product.available_quantity;
    END IF;

    -- Validation 3: Discount code check if provided
    v_total_amount := (p_quantity * p_unit_price) + COALESCE(p_tip_amount, 0);

    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) != '' THEN
        v_discount_result := public.validate_discount(p_discount_code, v_total_amount);
        IF (v_discount_result->>'valid')::boolean THEN
            v_discount_amount := (v_discount_result->>'discount_amount')::numeric;
            v_total_amount := GREATEST(0, v_total_amount - v_discount_amount);
            
            UPDATE public.discount_codes
            SET current_uses = current_uses + 1
            WHERE code = p_discount_code;
        END IF;
    END IF;

    -- Step 4: Atomic stock decrement with concurrency row count guard
    UPDATE public.products
    SET available_quantity = available_quantity - p_quantity,
        updated_at = NOW()
    WHERE id = p_product_id
      AND available_quantity >= p_quantity;

    GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
    IF v_rows_updated = 0 THEN
        RAISE EXCEPTION 'OUT_OF_STOCK: Stock changed concurrently during checkout';
    END IF;

    -- Step 5: Upsert customer profile
    INSERT INTO public.customers (id, name, phone, address, created_at)
    VALUES (p_customer_id, p_customer_name, p_customer_phone, p_delivery_address, NOW())
    ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name,
        address = EXCLUDED.address;

    -- Step 6: Create order record
    INSERT INTO public.orders (
        customer_id,
        total_amount,
        status,
        payment_method,
        payment_status,
        delivery_notes,
        created_at,
        updated_at
    ) VALUES (
        p_customer_id,
        v_total_amount,
        'PENDING_HARVEST',
        p_payment_method,
        CASE WHEN p_payment_method = 'COD' THEN 'COD_PENDING' ELSE 'PENDING' END,
        p_notes,
        NOW(),
        NOW()
    ) RETURNING id INTO v_order_id;

    -- Step 7: Create order item
    INSERT INTO public.order_items (
        order_id,
        product_id,
        quantity,
        unit_price,
        created_at
    ) VALUES (
        v_order_id,
        p_product_id,
        p_quantity,
        p_unit_price,
        NOW()
    );

    IF p_discount_code IS NOT NULL AND v_discount_amount > 0 THEN
        INSERT INTO public.discount_code_uses (code, order_id, customer_phone, used_at)
        VALUES (p_discount_code, v_order_id, p_customer_phone, NOW());
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'order_id', v_order_id,
        'total_amount', v_total_amount,
        'discount_applied', v_discount_amount
    );
END;
$$;

-- 8. PostgreSQL Privilege Inheritance Law Revocations
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_inventory TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.release_inventory TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_scan_session TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_rate_limit TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refund_rate_limit TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_discount TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.process_checkout TO authenticated, service_role;
