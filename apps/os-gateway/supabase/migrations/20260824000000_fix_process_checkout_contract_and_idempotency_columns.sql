-- ============================================================================
-- 20260824000000_fix_process_checkout_contract_and_idempotency_columns.sql
--
-- PURPOSE: Close two verified app<->schema contract drift bugs.
--
-- BUG 1 (P0 — checkout broken on fresh `supabase db reset`):
--   `OrderPersister.persistOrder` (apps/os-gateway/src/features/checkout/
--   order-persister.ts:30-49) calls `process_checkout` with the 13-parameter
--   multi-item signature (p_customer_name .. p_items) and expects a scalar
--   UUID return (it calls `orderId.slice(-6)` at line 60).
--   The consolidated migration 20260818100004 dropped all overloads and
--   recreated an 11-parameter single-product JSONB-returning variant whose
--   body also references non-existent columns (`customers.name`,
--   `customers.phone`, `order_items.unit_price`).
--   Result: on a database built from the canonical migration chain,
--   every checkout fails with `function public.process_checkout(...) does
--   not exist` (PostgREST 40418).
--
-- BUG 2 (P0 — idempotency cache write fails at runtime):
--   `OrderPersister.cacheResponse` writes to `checkout_idempotency.response_body`,
--   but the table (init_schema.sql:233-239) defines the column as `response`.
--   Every cache insert fails with `column "response_body" of relation
--   "checkout_idempotency" does not exist`, defeating double-submit
--   protection.
--
-- LAW COMPLIANCE (CLAUDE.md):
--   - Dynamic function introspection via pg_proc / pg_get_function_identity_arguments
--     to prevent Postgres error 42725 (overload collision). No hardcoded
--     signatures.
--   - Idempotent & forward-only (IF EXISTS guards, CREATE OR REPLACE).
--   - Financial precision: paise INTEGER / NUMERIC only. Zero FLOAT.
--   - SECURITY DEFINER with SET search_path = public, pg_temp.
--   - REVOKE EXECUTE from PUBLIC/anon/authenticated; explicit GRANTs.
--
-- VERIFICATION (run where Postgres is available):
--   SELECT process_checkout(
--     p_customer_name := 'Test', p_customer_phone := '9000000000',
--     p_customer_address := '', p_total_amount := 10000, p_farmer_tip := 0,
--     p_razorpay_order_id := NULL, p_request_ip := '127.0.0.1',
--     p_cluster_id := NULL, p_payment_method := 'COD',
--     p_payment_status := 'COD_PENDING', p_idempotency_key := 'test-key',
--     p_discount_code := NULL,
--     p_items := '[{"product_id":"<uuid>","quantity":2,"price_locked":5000,"name":"Tomato"}]'::jsonb
--   );
--   -- Must return a UUID, and products.available_quantity must drop by 2.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PART 1: Fix checkout_idempotency column drift (response -> response_body)
-- Data-preserving rename, guarded for idempotency.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name   = 'checkout_idempotency'
          AND column_name  = 'response'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name   = 'checkout_idempotency'
          AND column_name  = 'response_body'
    ) THEN
        ALTER TABLE public.checkout_idempotency
            RENAME COLUMN response TO response_body;
        RAISE NOTICE 'Renamed checkout_idempotency.response -> response_body';
    ELSE
        RAISE NOTICE 'checkout_idempotency.response_body already present; no rename needed';
    END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- PART 2: Drop ALL existing process_checkout overloads via catalog
-- introspection (prevents 42725 ambiguous-function errors).
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid,
               p.proname,
               pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'process_checkout'
    LOOP
        EXECUTE format(
            'DROP FUNCTION IF EXISTS public.%I(%s) CASCADE;',
            r.proname, r.args
        );
        RAISE NOTICE 'Dropped process_checkout(%)', r.args;
    END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- PART 3: Recreate the hardened 13-parameter multi-item checkout RPC that
-- matches the OrderPersister contract exactly.
--
-- Hardening inherited from every prior generation:
--   - C-2 quantity guard (positive integers only)            [init_schema]
--   - Atomic stock decrement + GET DIAGNOSTICS ROW_COUNT      [init/21.0]
--   - Two-phase locking: all product rows locked in product_id
--     order FIRST, then mutated (deadlock-free multi-item carts)
--   - Idempotency replay: same p_idempotency_key returns the
--     original order UUID instead of raising a unique violation
--   - Discount validation via validate_discount + usage
--     recording                                              [58.0/consolidated]
--   - SET search_path hardening                              [20260817]
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_checkout(
    p_customer_name     TEXT,
    p_customer_phone    TEXT,
    p_customer_address  TEXT,
    p_total_amount      INTEGER,
    p_farmer_tip        INTEGER DEFAULT 0,
    p_razorpay_order_id TEXT DEFAULT NULL,
    p_request_ip        TEXT DEFAULT NULL,
    p_cluster_id        UUID DEFAULT NULL,
    p_payment_method    TEXT DEFAULT 'COD',
    p_payment_status    TEXT DEFAULT 'COD_PENDING',
    p_idempotency_key   TEXT DEFAULT NULL,
    p_discount_code     TEXT DEFAULT NULL,
    p_items             JSONB DEFAULT '[]'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_customer_id      UUID;
    v_order_id         UUID;
    v_existing_order   UUID;
    v_item             JSONB;
    v_product_id       UUID;
    v_qty              NUMERIC;
    v_rows_updated     INTEGER := 0;
    v_discount_result  JSONB;
    v_discount_amount  INTEGER := 0;
BEGIN
    -- 0. Idempotency replay: a retried request with the same key returns
    --    the original order instead of failing on the UNIQUE constraint.
    IF p_idempotency_key IS NOT NULL THEN
        SELECT id INTO v_existing_order
        FROM public.orders
        WHERE idempotency_key = p_idempotency_key
        LIMIT 1;
        IF FOUND THEN
            RETURN v_existing_order;
        END IF;
    END IF;

    -- 1. Discount validation (if a code is supplied).
    --    The app-supplied p_total_amount is server-computed upstream by
    --    PriceResolver; we validate the code against it and record usage.
    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        v_discount_result := public.validate_discount(p_discount_code, p_total_amount::NUMERIC);
        IF (v_discount_result->>'valid')::boolean THEN
            v_discount_amount := (v_discount_result->>'discount_amount')::INTEGER;
        END IF;
    END IF;

    -- 2. Upsert customer (phone = identity).
    INSERT INTO public.customers (full_name, phone_number, address, status)
    VALUES (p_customer_name, p_customer_phone, p_customer_address, 'active')
    ON CONFLICT (phone_number) DO UPDATE
        SET full_name    = EXCLUDED.full_name,
            address      = COALESCE(EXCLUDED.address, customers.address),
            total_orders = customers.total_orders + 1,
            total_spent  = customers.total_spent + p_total_amount,
            updated_at   = NOW()
    RETURNING id INTO v_customer_id;

    -- 3. Create order.
    INSERT INTO public.orders (
        customer_id, customer_name, customer_phone, customer_address,
        total_amount, farmer_tip, razorpay_order_id, request_ip,
        cluster_id, payment_method, payment_status, idempotency_key,
        coupon_code
    ) VALUES (
        v_customer_id, p_customer_name, p_customer_phone, p_customer_address,
        p_total_amount, p_farmer_tip, p_razorpay_order_id, p_request_ip,
        p_cluster_id, p_payment_method, p_payment_status, p_idempotency_key,
        NULLIF(TRIM(COALESCE(p_discount_code, '')), '')
    )
    RETURNING id INTO v_order_id;

    -- 4. Phase A — lock every product row in product_id order.
    --     (Sorted acquisition prevents deadlocks between concurrent
    --      multi-item carts on shared products.)
    FOR v_item IN
        SELECT je.value
        FROM jsonb_array_elements(p_items) AS je
        ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        IF v_product_id IS NOT NULL THEN
            PERFORM 1 FROM public.products
            WHERE id = v_product_id
            FOR UPDATE;
        END IF;
    END LOOP;

    -- 5. Phase B — validate quantities, insert items, decrement stock.
    FOR v_item IN
        SELECT je.value
        FROM jsonb_array_elements(p_items) AS je
        ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;

        -- GUARD (C-2): positive integers only. Blocks the classic
        -- negative-quantity stock-inflation exploit:
        --   WHERE available_quantity >= -1000000  (always TRUE)
        --   SET  available_quantity = available_quantity - (-1000000)
        IF v_qty IS NULL OR v_qty <= 0 OR v_qty != FLOOR(v_qty) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be a positive integer (got %)', v_qty;
        END IF;

        INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_locked)
        VALUES (
            v_order_id,
            v_product_id,
            v_item->>'name',
            v_qty,
            (v_item->>'price_locked')::INTEGER
        );

        IF v_product_id IS NOT NULL THEN
            UPDATE public.products
            SET available_quantity = available_quantity - v_qty,
                stock_available    = (available_quantity - v_qty) > 0,
                updated_at         = NOW()
            WHERE id = v_product_id
              AND available_quantity >= v_qty;

            GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
            IF v_rows_updated = 0 THEN
                RAISE EXCEPTION 'OUT_OF_STOCK: Insufficient stock for product %', v_product_id;
            END IF;
        END IF;
    END LOOP;

    -- 6. Record discount usage (code validated in step 1).
    IF p_discount_code IS NOT NULL AND v_discount_amount > 0 THEN
        UPDATE public.discount_codes
        SET current_uses = current_uses + 1
        WHERE code = p_discount_code;

        INSERT INTO public.discount_code_uses (code, order_id, customer_phone)
        VALUES (p_discount_code, v_order_id, p_customer_phone);
    END IF;

    RETURN v_order_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- PART 4: PostgreSQL Privilege Inheritance Law.
-- anon/authenticated inherit EXECUTE from PUBLIC — revoke, then grant
-- explicitly to the roles that legitimately call checkout.
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.process_checkout FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_checkout TO authenticated, service_role;
