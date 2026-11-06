-- ============================================================================
-- JAYEON OS — MIGRATION: WO-F14 checkout money-trust contract
-- Version: 20261106000000
-- Work order: issue #147 WO-F14 (P0, launch-blocking)
-- Baseline: main @ 902d90028dc7f77e6549f8fb44e003b704d0a390
--
-- DEFECT (F-14, Phase-0 clone test, reproduced on a clean replay of this
-- chain — see PR evidence): public.process_checkout is SECURITY DEFINER and
-- executable by `authenticated`. Every money-bearing value it persists is a
-- caller parameter, verbatim:
--   * orders.total_amount      <- p_total_amount
--   * orders.farmer_tip        <- p_farmer_tip
--   * orders.payment_status    <- p_payment_status
--   * order_items.price_locked <- p_items[].price_locked
-- The gateway (checkout-service.ts -> order-persister.ts) computes these
-- server-side, but a direct authenticated PostgREST/RPC caller bypasses it
-- entirely: a 1-paise total (1 = Rs 0.01), tampered item prices, a caller-
-- declared payment_status='PAID', or a negative tip all persist (verified
-- against the baseline: tests T01, T02a/b, T03, T04a, T04c FAIL on baseline,
-- PASS after this migration).
--
-- CONTRACT AFTER THIS MIGRATION (WO-F14 §2):
--   Caller may express purchase intent only: product ids, quantities,
--   delivery details, coupon code, idempotency key, and a farmer tip
--   (non-negative integer paise).
--   The DATABASE is authoritative for:
--     - item prices: order_items.price_locked := products.price_per_unit
--       (catalogue row locked FOR UPDATE in the existing first pass);
--     - the order total: subtotal (per-line ROUND(qty*price), the P0-1
--       parity rule) minus the coupon discount (re-derived from the
--       `coupons` table with the exact semantics of checkout-service.ts)
--       plus the tip. A caller total that differs is rejected
--       (PRICE_MISMATCH) — including the legitimate drift race, which now
--       fails closed at checkout instead of storing a total that mismatches
--       the charged amount.
--     - the initial payment state: derived from the rail (COD ->
--       COD_PENDING, RAZORPAY -> PENDING). Any other caller-asserted
--       p_payment_status is rejected. The trusted provider-confirmation
--       path (webhook, PENDING -> PAID) is unchanged and remains the only
--       way to reach PAID.
--     - rail purity: a COD order cannot bind a gateway order id
--       (r128 C1 invariant "the two rails cannot cross"). Duplicate
--       razorpay_order_id bindings are already blocked by the partial
--       unique index uq_orders_razorpay_order_id (20261009000000) and are
--       NOT re-implemented here.
--
-- PRESERVED (verified by the T05–T09 regression suite on both baseline and
-- fix): the gateway's calling convention (it already sends server-computed
-- totals, canonical prices, and the rail-consistent initial status, so no
-- application change is required); atomic inventory validation and decrement;
-- idempotency-key replay; the customers upsert/counter flow; the
-- validate_discount / discount_codes usage recording; guest checkout
-- (process_guest_checkout is untouched — service-role only, separately
-- authorized); EXECUTE grants (re-asserted below).
--
-- SCOPE NOTES / EXCLUSIONS:
--   * No new backend, no payout/ledger/KYC/COD-flow changes (WO-F14 §3).
--   * Items without a resolvable catalogue product_id are now rejected
--     (ITEM_NOT_IN_CATALOGUE): they cannot be priced server-side. The
--     production gateway already rejects them ("no longer available for
--     purchase") — only the non-production mock path ever sent them.
--   * An empty items array is rejected (EMPTY_CART); the gateway never
--     sends one.
--   * process_guest_checkout keeps its current body by design: it is
--     executable only by service_role (the trusted gateway), tested by T09;
--     hardening its internals is explicitly out of scope for WO-F14.
-- ============================================================================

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
    -- WO-F14: server-side money recomputation
    v_server_price     INTEGER;
    v_server_name      TEXT;
    v_subtotal         NUMERIC := 0;
    v_coupon_type      TEXT;
    v_coupon_value     NUMERIC;
    v_coupon_min       NUMERIC;
    v_coupon_discount  NUMERIC := 0;
    v_expected_total   INTEGER;
    v_method           TEXT;
    v_initial_status   TEXT;
    v_tip              INTEGER;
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

    -- =====================================================================
    -- WO-F14: trusted checkout contract — validated BEFORE any write.
    -- =====================================================================

    -- (1) Payment rail and initial state are DERIVED, never caller-asserted.
    v_method := COALESCE(p_payment_method, 'COD');
    IF v_method NOT IN ('COD', 'RAZORPAY') THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_METHOD: %', v_method;
    END IF;
    v_initial_status := CASE WHEN v_method = 'COD' THEN 'COD_PENDING' ELSE 'PENDING' END;
    IF p_payment_status IS NOT NULL AND p_payment_status <> v_initial_status THEN
        RAISE EXCEPTION 'PAYMENT_STATUS_NOT_CALLER_AUTHORIZED: checkout must begin in % (got %); the provider-confirmation path owns every later transition', v_initial_status, p_payment_status;
    END IF;
    IF v_method = 'COD' AND p_razorpay_order_id IS NOT NULL THEN
        RAISE EXCEPTION 'COD_ORDER_CANNOT_BIND_GATEWAY_ID: a COD order never carries a Razorpay gateway order id (r128 C1)';
    END IF;

    -- (2) The tip is customer intent, but must be a non-negative integer.
    v_tip := COALESCE(p_farmer_tip, 0);
    IF v_tip < 0 THEN
        RAISE EXCEPTION 'INVALID_TIP: farmer tip must be >= 0 paise (got %)', v_tip;
    END IF;

    -- (3) Items must be priceable from the catalogue.
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'EMPTY_CART: p_items must be a non-empty JSON array';
    END IF;

    -- Pass 1 (existing lock discipline, extended to fetch the canonical
    -- price and validate the item against the catalogue): lock every
    -- product row FOR UPDATE in stable product_id order, guard quantity,
    -- accumulate the server-side subtotal with per-line rounding (P0-1).
    FOR v_item IN
        SELECT je.value
        FROM jsonb_array_elements(p_items) AS je
        ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        IF v_product_id IS NULL THEN
            RAISE EXCEPTION 'ITEM_NOT_IN_CATALOGUE: every checkout item requires a product_id (server pricing is impossible otherwise)';
        END IF;
        SELECT p.price_per_unit, p.name
          INTO v_server_price, v_server_name
        FROM public.products p
        WHERE p.id = v_product_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'PRODUCT_NOT_FOUND: %', v_product_id;
        END IF;
        IF v_server_price IS NULL OR v_server_price <= 0 THEN
            RAISE EXCEPTION 'PRODUCT_NOT_PRICED: %', v_product_id;
        END IF;

        v_qty := (v_item->>'quantity')::NUMERIC;

        -- GUARD (P0-1): positive dyadic quarter multiples allowed.
        IF v_qty IS NULL OR v_qty <= 0 OR (v_qty * 4) != FLOOR(v_qty * 4) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be a positive multiple of 0.25 (got %)', v_qty;
        END IF;

        v_subtotal := v_subtotal + ROUND(v_qty * v_server_price);
    END LOOP;

    -- (4) Coupon discount, re-derived from the `coupons` table with the
    -- exact semantics of checkout-service.ts (the gateway's own authority):
    --   lookup UPPER(TRIM(code)), is_active, not expired;
    --   percentage -> round-to-nearest-paise at the discount;
    --   fixed      -> integer paise value; clamped to the subtotal;
    --   applied only when subtotal >= COALESCE(min_order_value, 0).
    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        SELECT c.discount_type, c.discount_value, c.min_order_value
          INTO v_coupon_type, v_coupon_value, v_coupon_min
        FROM public.coupons c
        WHERE c.code = UPPER(TRIM(p_discount_code))
          AND c.is_active = TRUE
          AND (c.expires_at IS NULL OR c.expires_at > NOW())
        LIMIT 1;
        IF FOUND AND v_subtotal >= COALESCE(v_coupon_min, 0) THEN
            v_coupon_discount := CASE WHEN v_coupon_type = 'percentage'
                THEN ROUND(v_subtotal * COALESCE(v_coupon_value, 0) / 100)
                ELSE COALESCE(v_coupon_value, 0)
            END;
            v_coupon_discount := LEAST(v_coupon_discount, v_subtotal);
            IF v_coupon_discount <> FLOOR(v_coupon_discount) THEN
                RAISE EXCEPTION 'COUPON_NOT_INTEGER_PAISE: coupon % resolves to a fractional paise amount', p_discount_code;
            END IF;
        END IF;
    END IF;

    -- (5) The order total is the server-computed value; a differing caller
    -- total is rejected (fail closed — including the price-drift race,
    -- which must not store a total that mismatches the charged amount).
    v_expected_total := (v_subtotal - v_coupon_discount + v_tip)::INTEGER;
    IF p_total_amount IS NULL OR p_total_amount <> v_expected_total THEN
        RAISE EXCEPTION 'PRICE_MISMATCH: caller total % does not match the server-computed total % (subtotal %, coupon discount %, tip %)', p_total_amount, v_expected_total, v_subtotal, v_coupon_discount, v_tip;
    END IF;

    -- (6) Validate the caller-supplied code against the legacy
    -- discount_codes system too (behaviour preserved from the previous
    -- definition: usage recording only, never a total change).
    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        v_discount_result := public.validate_discount(p_discount_code, v_subtotal::NUMERIC);
        IF (v_discount_result->>'valid')::boolean THEN
            v_discount_amount := (v_discount_result->>'discount_amount')::INTEGER;
        END IF;
    END IF;

    -- =====================================================================
    -- Writes (identical shape to the previous definition, with the
    -- server-derived money values).
    -- =====================================================================
    INSERT INTO public.orders (
        customer_id, customer_name, customer_phone, customer_address,
        total_amount, farmer_tip, razorpay_order_id, request_ip,
        cluster_id, payment_method, payment_status, idempotency_key,
        coupon_code
    ) VALUES (
        v_customer_id, v_customer_name, v_customer_phone, v_customer_address,
        v_expected_total, v_tip, p_razorpay_order_id, p_request_ip,
        p_cluster_id, v_method, v_initial_status, p_idempotency_key,
        NULLIF(TRIM(COALESCE(p_discount_code, '')), '')
    )
    RETURNING id INTO v_order_id;

    UPDATE public.customers
    SET total_orders = total_orders + 1,
        total_spent  = total_spent  + v_expected_total,
        updated_at   = NOW()
    WHERE id = v_customer_id;

    -- Pass 2: persist items at the SERVER price and decrement stock.
    FOR v_item IN
        SELECT je.value
        FROM jsonb_array_elements(p_items) AS je
        ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;

        SELECT p.price_per_unit, p.name
          INTO v_server_price, v_server_name
        FROM public.products p
        WHERE p.id = v_product_id;

        INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_locked)
        VALUES (
            v_order_id,
            v_product_id,
            v_server_name,
            v_qty,
            v_server_price
        );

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
