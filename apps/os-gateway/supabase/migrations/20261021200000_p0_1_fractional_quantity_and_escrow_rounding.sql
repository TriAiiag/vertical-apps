-- ============================================================================
-- JAYEON OS — MIGRATION: P0-1 Fractional Quantity Contract & Escrow Rounding
-- Version: 20261021200000
-- Directives: P0-1 (Issue #103, Dispatch r192)
--
-- PURPOSE:
-- 1. Permits positive dyadic quarter-unit quantities (multiples of 0.25:
--    0.25, 0.50, 0.75, 1.00...) for weight-based produce (e.g. 0.25kg drumstick,
--    0.25kg spices, 0.5kg bhindi) across both process_checkout (authenticated)
--    and process_guest_checkout (guest COD).
-- 2. Maintains fail-closed rejection of non-positive, zero, and non-quarter floats
--    via: `(v_qty * 4) != FLOOR(v_qty * 4) OR v_qty <= 0`.
-- 3. Synchronizes release_escrow_for_order aggregation with TypeScript per-line
--    rounding: switches `ROUND(SUM(qty * price))` to `SUM(ROUND(qty * price))`,
--    ensuring bit-identical parity between checkout total and escrow release.
--
-- PRIVILEGES:
--   - process_checkout: REVOKE from PUBLIC, anon; GRANT to authenticated, service_role.
--   - process_guest_checkout: REVOKE from PUBLIC, anon, authenticated; GRANT to service_role.
--   - release_escrow_for_order: REVOKE from PUBLIC, anon; GRANT to service_role.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PART 1: process_checkout (Authenticated Path)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_checkout(
    p_total_amount       INTEGER,
    p_farmer_tip         INTEGER DEFAULT 0,
    p_razorpay_order_id  TEXT DEFAULT NULL,
    p_request_ip         TEXT DEFAULT NULL,
    p_cluster_id         UUID DEFAULT NULL,
    p_payment_method     TEXT DEFAULT 'COD',
    p_payment_status     TEXT DEFAULT 'COD_PENDING',
    p_idempotency_key    TEXT DEFAULT NULL,
    p_discount_code      TEXT DEFAULT NULL,
    p_items              JSONB DEFAULT '[]'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_customer_id      UUID;
    v_customer_name    TEXT;
    v_customer_phone   TEXT;
    v_customer_address TEXT;
    v_order_id         UUID;
    v_existing_order   UUID;
    v_item             JSONB;
    v_product_id       UUID;
    v_qty              NUMERIC;
    v_rows_updated     INTEGER := 0;
    v_discount_result  JSONB;
    v_discount_amount  INTEGER := 0;
    v_jwt_phone        TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: process_checkout requires an authenticated caller (auth.uid() is NULL)';
    END IF;

    SELECT id, full_name, phone_number, address
      INTO v_customer_id, v_customer_name, v_customer_phone, v_customer_address
    FROM public.customers
    WHERE user_id = auth.uid()
    LIMIT 1;

    IF NOT FOUND THEN
        v_jwt_phone := auth.jwt() ->> 'phone';
        IF v_jwt_phone IS NULL OR v_jwt_phone = '' THEN
            RAISE EXCEPTION 'UNVERIFIED_PHONE: Cannot checkout without OTP-verified phone in JWT';
        END IF;

        INSERT INTO public.customers (
            user_id, full_name, phone_number, address
        )
        VALUES (
            auth.uid(),
            COALESCE(auth.jwt() ->> 'name', auth.jwt() -> 'user_metadata' ->> 'full_name', 'Unknown'),
            v_jwt_phone,
            ''
        )
        ON CONFLICT (phone_number) DO UPDATE
            SET user_id    = EXCLUDED.user_id,
                full_name  = COALESCE(NULLIF(customers.full_name, ''), EXCLUDED.full_name),
                updated_at = NOW()
            WHERE customers.user_id IS NULL
        RETURNING id, full_name, phone_number, address
          INTO v_customer_id, v_customer_name, v_customer_phone, v_customer_address;

        IF v_customer_id IS NULL THEN
            RAISE EXCEPTION 'PHONE_OWNED_BY_ANOTHER_USER: Cannot checkout — phone number is already linked to a different account';
        END IF;
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT id INTO v_existing_order
        FROM public.orders
        WHERE idempotency_key = p_idempotency_key
          AND customer_id     = v_customer_id
        LIMIT 1;
        IF FOUND THEN
            RETURN v_existing_order;
        END IF;
    END IF;

    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        v_discount_result := public.validate_discount(p_discount_code, p_total_amount::NUMERIC);
        IF (v_discount_result->>'valid')::boolean THEN
            v_discount_amount := (v_discount_result->>'discount_amount')::INTEGER;
        END IF;
    END IF;

    INSERT INTO public.orders (
        customer_id, customer_name, customer_phone, customer_address,
        total_amount, farmer_tip, razorpay_order_id, request_ip,
        cluster_id, payment_method, payment_status, idempotency_key,
        coupon_code
    ) VALUES (
        v_customer_id, v_customer_name, v_customer_phone, v_customer_address,
        p_total_amount, p_farmer_tip, p_razorpay_order_id, p_request_ip,
        p_cluster_id, p_payment_method, p_payment_status, p_idempotency_key,
        NULLIF(TRIM(COALESCE(p_discount_code, '')), '')
    )
    RETURNING id INTO v_order_id;

    UPDATE public.customers
    SET total_orders = total_orders + 1,
        total_spent  = total_spent  + p_total_amount,
        updated_at   = NOW()
    WHERE id = v_customer_id;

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

    FOR v_item IN
        SELECT je.value
        FROM jsonb_array_elements(p_items) AS je
        ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;

        -- GUARD (P0-1): Positive dyadic quarter multiples allowed (0.25, 0.50, 0.75, 1.00...).
        -- Blocks negative quantities, zero, and arbitrary non-quarter floats.
        IF v_qty IS NULL OR v_qty <= 0 OR (v_qty * 4) != FLOOR(v_qty * 4) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be a positive multiple of 0.25 (got %)', v_qty;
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

    IF p_discount_code IS NOT NULL AND v_discount_amount > 0 THEN
        UPDATE public.discount_codes
        SET current_uses = current_uses + 1
        WHERE code = p_discount_code;

        INSERT INTO public.discount_code_uses (code, order_id, customer_phone)
        VALUES (p_discount_code, v_order_id, v_customer_phone);
    END IF;

    RETURN v_order_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_checkout FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_checkout TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- PART 2: process_guest_checkout (Guest COD Path)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_guest_checkout(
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
    v_customer_id     UUID;
    v_order_id        UUID;
    v_existing_order  UUID;
    v_item            JSONB;
    v_product_id      UUID;
    v_qty             NUMERIC;
    v_rows_updated    INTEGER := 0;
    v_discount_result JSONB;
    v_discount_amount INTEGER := 0;
    v_clean_phone     TEXT;
BEGIN
    v_clean_phone := NULLIF(REGEXP_REPLACE(COALESCE(p_customer_phone, ''), '\D', '', 'g'), '');
    IF v_clean_phone IS NULL OR LENGTH(v_clean_phone) < 10 THEN
        RAISE EXCEPTION 'INVALID_PHONE: Guest checkout requires a valid phone number of at least 10 digits';
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT id INTO v_existing_order
        FROM public.orders
        WHERE idempotency_key = p_idempotency_key
          AND customer_phone  = p_customer_phone
        LIMIT 1;
        IF FOUND THEN
            RETURN v_existing_order;
        END IF;
    END IF;

    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        v_discount_result := public.validate_discount(p_discount_code, p_total_amount::NUMERIC);
        IF (v_discount_result->>'valid')::boolean THEN
            v_discount_amount := (v_discount_result->>'discount_amount')::INTEGER;
        END IF;
    END IF;

    INSERT INTO public.customers (full_name, phone_number, address, status, user_id)
    VALUES (
        COALESCE(NULLIF(TRIM(p_customer_name), ''), 'Guest Customer'),
        p_customer_phone,
        COALESCE(p_customer_address, ''),
        'active',
        NULL
    )
    ON CONFLICT (phone_number) DO UPDATE
        SET full_name    = COALESCE(NULLIF(TRIM(EXCLUDED.full_name), ''), customers.full_name),
            address      = COALESCE(NULLIF(TRIM(EXCLUDED.address), ''), customers.address),
            total_orders = customers.total_orders + 1,
            total_spent  = customers.total_spent + p_total_amount,
            updated_at   = NOW()
    RETURNING id INTO v_customer_id;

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

    FOR v_item IN
        SELECT je.value FROM jsonb_array_elements(p_items) AS je
        ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        IF v_product_id IS NOT NULL THEN
            PERFORM 1 FROM public.products WHERE id = v_product_id FOR UPDATE;
        END IF;
    END LOOP;

    FOR v_item IN
        SELECT je.value FROM jsonb_array_elements(p_items) AS je
        ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;

        -- GUARD (P0-1): Positive dyadic quarter multiples allowed (0.25, 0.50, 0.75, 1.00...).
        IF v_qty IS NULL OR v_qty <= 0 OR (v_qty * 4) != FLOOR(v_qty * 4) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be a positive multiple of 0.25 (got %)', v_qty;
        END IF;

        INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_locked)
        VALUES (v_order_id, v_product_id, v_item->>'name', v_qty, (v_item->>'price_locked')::INTEGER);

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

REVOKE EXECUTE ON FUNCTION public.process_guest_checkout FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_guest_checkout TO service_role;

-- ----------------------------------------------------------------------------
-- PART 3: release_escrow_for_order (Per-Line Rounding Synchronized with TS)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_escrow_for_order(
    p_order_id  UUID,
    p_threshold BIGINT DEFAULT 10000000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order         public.orders;
    v_farmer        RECORD;
    v_results       JSONB := '[]'::JSONB;
    v_established   BOOLEAN;
    v_payout_status TEXT;
    v_has_rows      BOOLEAN := FALSE;
BEGIN
    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF v_order.id IS NULL THEN
        RAISE EXCEPTION 'release_escrow_for_order: order % not found', p_order_id;
    END IF;

    -- D-1 guards, rechecked under lock ------------------------------------
    IF v_order.status <> 'COMPLETED' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'order_not_completed');
    END IF;

    IF v_order.completed_at IS NULL
       OR v_order.completed_at > NOW() - INTERVAL '48 hours' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'dispute_window_open');
    END IF;

    IF v_order.payment_status <> 'PAID' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'payment_status_not_paid');
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.order_id = p_order_id
          AND d.status IN ('pending', 'under_investigation', 'escalated')
    ) THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'active_dispute');
    END IF;

    -- Audit-chain repair (idempotent, runs on EVERY path incl. replay):
    -- flip the capture-time hold row when present. A webhook retry can
    -- insert a hold row AFTER release ran (out-of-order delivery); the
    -- replay path must still repair it.
    UPDATE public.escrow_ledger
       SET status = 'RELEASED',
           processed_at = NOW(),
           updated_at = NOW()
     WHERE order_id = p_order_id
       AND type = 'ESCROW_HOLD'
       AND status = 'PENDING';

    -- Idempotency backstop: replay is a no-op with the prior outcome ------
    IF EXISTS (
        SELECT 1 FROM public.escrow_ledger e
        WHERE e.order_id = p_order_id AND e.type = 'ESCROW_RELEASE'
    ) THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', true,
                                  'replayed', true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.payouts p
        WHERE p.order_id = p_order_id
    ) THEN
        RAISE EXCEPTION 'release_escrow_for_order: order % has payouts rows but no ESCROW_RELEASE audit row', p_order_id;
    END IF;

    -- Per-farmer aggregation from the system of record ---------------------
    -- P0-1 FIX: per-line rounding SUM(ROUND(qty * price)) ensures exact
    -- bit-identical parity with TypeScript Math.round per-line accumulator.
    FOR v_farmer IN
        SELECT p.farmer_id,
               SUM(ROUND(oi.quantity * oi.price_locked))::BIGINT AS amount
        FROM public.order_items oi
        JOIN public.products p ON p.id = oi.product_id
        WHERE oi.order_id = p_order_id
          AND p.farmer_id IS NOT NULL
        GROUP BY p.farmer_id
    LOOP
        v_has_rows := TRUE;

        -- D-2 gate: established = >= 3 distinct completed paid orders
        -- containing this farmer's items. The order being released is
        -- COMPLETED + PAID by the guards above, so it counts toward the 3.
        SELECT COUNT(DISTINCT o.id) >= 3
          INTO v_established
          FROM public.orders o
          JOIN public.order_items oi2 ON oi2.order_id = o.id
          JOIN public.products p2 ON p2.id = oi2.product_id
         WHERE p2.farmer_id = v_farmer.farmer_id
           AND o.status = 'COMPLETED'
           AND o.payment_status = 'PAID';

        -- Conservative at the exact boundary: >= threshold reviews.
        IF v_farmer.amount >= p_threshold OR NOT v_established THEN
            v_payout_status := 'HELD_FOR_REVIEW';
        ELSE
            v_payout_status := 'PENDING';
        END IF;

        INSERT INTO public.payouts (
            farmer_id, order_id, amount, status
        ) VALUES (
            v_farmer.farmer_id,
            p_order_id,
            v_farmer.amount,
            v_payout_status
        )
        ON CONFLICT DO NOTHING;

        v_results := v_results || jsonb_build_object(
            'farmer_id', v_farmer.farmer_id,
            'amount', v_farmer.amount,
            'status', v_payout_status
        );
    END LOOP;

    IF NOT v_has_rows THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'no_farmer_items');
    END IF;

    INSERT INTO public.escrow_ledger (
        order_id, type, amount, status, metadata
    ) VALUES (
        p_order_id,
        'ESCROW_RELEASE',
        (SELECT COALESCE(SUM((v->>'amount')::BIGINT), 0) FROM jsonb_array_elements(v_results) v),
        'RELEASED',
        jsonb_build_object('farmer_breakdown', v_results)
    )
    ON CONFLICT (order_id) WHERE type = 'ESCROW_RELEASE' DO NOTHING;

    RETURN jsonb_build_object(
        'order_id', p_order_id,
        'released', true,
        'replayed', false,
        'farmers', v_results
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_escrow_for_order(UUID, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_escrow_for_order(UUID, BIGINT) TO service_role;
