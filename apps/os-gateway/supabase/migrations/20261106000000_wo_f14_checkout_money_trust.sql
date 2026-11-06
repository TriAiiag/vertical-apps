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
--   (integer paise, 0..5000). Limited-use coupons also require a
--   server-created reservation, checked and linked atomically by SQL.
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
-- PRESERVED: atomic inventory validation and decrement; idempotency-key
-- replay; the customers upsert/counter flow; validate_discount /
-- discount_codes usage recording; the service-role-only guest checkout path.
-- The authenticated gateway call is extended only to pass its server-created
-- limited-use coupon reservation UUID; all monetary and eligibility decisions
-- are re-validated by this SQL function.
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

-- The previous 10-argument identity must be removed; otherwise PostgREST
-- may see overlapping overloads when the new optional parameter is omitted.
DROP FUNCTION IF EXISTS public.process_checkout(
    INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB
);

CREATE OR REPLACE FUNCTION public.process_checkout(
    p_total_amount          INTEGER,
    p_farmer_tip            INTEGER DEFAULT 0,
    p_razorpay_order_id     TEXT DEFAULT NULL,
    p_request_ip            TEXT DEFAULT NULL,
    p_cluster_id            UUID DEFAULT NULL,
    p_payment_method        TEXT DEFAULT 'COD',
    p_payment_status        TEXT DEFAULT 'COD_PENDING',
    p_idempotency_key       TEXT DEFAULT NULL,
    p_discount_code         TEXT DEFAULT NULL,
    p_items                 JSONB DEFAULT '[]'::JSONB,
    p_coupon_reservation_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
    v_product_unit     TEXT;
    v_subtotal         NUMERIC := 0;
    v_coupon_id        UUID;
    v_coupon_type      TEXT;
    v_coupon_value     NUMERIC;
    v_coupon_min       NUMERIC;
    v_coupon_max_uses  INTEGER;
    v_coupon_uses      INTEGER;
    v_coupon_active    BOOLEAN;
    v_coupon_expires   TIMESTAMPTZ;
    v_active_reserves  INTEGER := 0;
    v_res_coupon_id    UUID;
    v_res_status       TEXT;
    v_res_expires      TIMESTAMPTZ;
    v_res_order_id     UUID;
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
            -- A retry can create a fresh reservation before reaching this DB
            -- idempotency guard (for example, when the response-cache write
            -- failed). Expire the unused reservation instead of stranding
            -- capacity or attaching it to an earlier order.
            IF p_coupon_reservation_id IS NOT NULL THEN
                UPDATE public.coupon_reservations
                   SET status = 'expired'
                 WHERE id = p_coupon_reservation_id
                   AND status = 'reserved'
                   AND order_id IS NULL;
            END IF;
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

    -- (2) The tip is customer intent, bounded by the existing UI contract:
    -- integer paise in [0, 5000] (maximum ₹50).
    v_tip := COALESCE(p_farmer_tip, 0);
    IF v_tip < 0 OR v_tip > 5000 THEN
        RAISE EXCEPTION 'INVALID_TIP: farmer tip must be between 0 and 5000 paise (got %)', v_tip;
    END IF;

    -- (3) Enforce the same cart limits as checkoutPayloadSchema in the DB.
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'EMPTY_CART: p_items must be a non-empty JSON array';
    END IF;
    IF jsonb_array_length(p_items) > 50 THEN
        RAISE EXCEPTION 'TOO_MANY_ITEMS: checkout supports at most 50 cart lines';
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
        SELECT p.price_per_unit, p.name, p.unit
          INTO v_server_price, v_server_name, v_product_unit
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

        -- Mirror PriceResolver/schema rules at the database boundary:
        -- positive, <=1000, quarter-step for kg, whole units otherwise.
        IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 1000 THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: quantity must be > 0 and <= 1000 (got %)', v_qty;
        END IF;
        IF LOWER(COALESCE(v_product_unit, 'kg')) IN ('kg', 'kilogram') THEN
            IF (v_qty * 4) != FLOOR(v_qty * 4) THEN
                RAISE EXCEPTION 'INVALID_QUANTITY: kilogram quantity must be a positive multiple of 0.25 (got %)', v_qty;
            END IF;
        ELSIF v_qty <> FLOOR(v_qty) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY_FOR_UNIT: % products require whole-unit quantities (got %)', v_product_unit, v_qty;
        END IF;

        v_subtotal := v_subtotal + ROUND(v_qty * v_server_price);
    END LOOP;

    -- (4) Coupon discount and limited-use capacity are DB-authoritative.
    -- Lock the coupon first (also used by the reservation INSERT trigger),
    -- then lock the server-created reservation before applying the discount.
    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        SELECT c.id, c.discount_type, c.discount_value, c.min_order_value,
               c.max_uses, COALESCE(c.current_uses, 0), c.is_active, c.expires_at
          INTO v_coupon_id, v_coupon_type, v_coupon_value, v_coupon_min,
               v_coupon_max_uses, v_coupon_uses, v_coupon_active, v_coupon_expires
        FROM public.coupons c
        WHERE c.code = UPPER(TRIM(p_discount_code))
        FOR UPDATE;

        IF FOUND AND v_coupon_active AND (v_coupon_expires IS NULL OR v_coupon_expires > NOW()) THEN
            IF v_subtotal >= COALESCE(v_coupon_min, 0) THEN
                IF v_coupon_max_uses IS NOT NULL THEN
                    IF p_coupon_reservation_id IS NULL THEN
                        RAISE EXCEPTION 'COUPON_RESERVATION_REQUIRED: limited-use coupon % requires a server-created reservation', p_discount_code;
                    END IF;

                    SELECT cr.coupon_id, cr.status, cr.expires_at, cr.order_id
                      INTO v_res_coupon_id, v_res_status, v_res_expires, v_res_order_id
                    FROM public.coupon_reservations cr
                    WHERE cr.id = p_coupon_reservation_id
                    FOR UPDATE;

                    IF NOT FOUND
                       OR v_res_coupon_id IS DISTINCT FROM v_coupon_id
                       OR v_res_status IS DISTINCT FROM 'reserved'
                       OR v_res_expires <= NOW()
                       OR v_res_order_id IS NOT NULL THEN
                        RAISE EXCEPTION 'INVALID_COUPON_RESERVATION: reservation must be active, unexpired, unused and for coupon %', p_discount_code;
                    END IF;

                    SELECT COUNT(*)::INTEGER
                      INTO v_active_reserves
                    FROM public.coupon_reservations cr
                    WHERE cr.coupon_id = v_coupon_id
                      AND cr.status = 'reserved'
                      AND cr.expires_at > NOW();
                    IF v_coupon_uses + v_active_reserves > v_coupon_max_uses THEN
                        RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED: coupon % has no remaining capacity', p_discount_code;
                    END IF;
                ELSIF p_coupon_reservation_id IS NOT NULL THEN
                    RAISE EXCEPTION 'UNEXPECTED_COUPON_RESERVATION: unlimited-use coupon % must not consume a reservation', p_discount_code;
                END IF;

                v_coupon_discount := CASE WHEN v_coupon_type = 'percentage'
                    THEN ROUND(v_subtotal * COALESCE(v_coupon_value, 0) / 100)
                    ELSE COALESCE(v_coupon_value, 0)
                END;
                v_coupon_discount := LEAST(v_coupon_discount, v_subtotal);
                IF v_coupon_discount <> FLOOR(v_coupon_discount) THEN
                    RAISE EXCEPTION 'COUPON_NOT_INTEGER_PAISE: coupon % resolves to a fractional paise amount', p_discount_code;
                END IF;
            ELSIF p_coupon_reservation_id IS NOT NULL THEN
                RAISE EXCEPTION 'COUPON_RESERVATION_NOT_APPLICABLE: cart does not meet coupon minimum for %', p_discount_code;
            END IF;
        ELSIF p_coupon_reservation_id IS NOT NULL THEN
            RAISE EXCEPTION 'COUPON_NOT_AVAILABLE: coupon % is inactive, expired or unknown', p_discount_code;
        END IF;
    ELSIF p_coupon_reservation_id IS NOT NULL THEN
        RAISE EXCEPTION 'COUPON_RESERVATION_NOT_APPLICABLE: reservation supplied without a coupon code';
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
        coupon_code, coupon_reservation_id
    ) VALUES (
        v_customer_id, v_customer_name, v_customer_phone, v_customer_address,
        v_expected_total, v_tip, p_razorpay_order_id, p_request_ip,
        p_cluster_id, v_method, v_initial_status, p_idempotency_key,
        NULLIF(TRIM(COALESCE(p_discount_code, '')), ''), p_coupon_reservation_id
    )
    RETURNING id INTO v_order_id;

    -- Bind the reservation atomically to this order. A failure aborts the
    -- entire checkout transaction, including the order and stock changes.
    IF p_coupon_reservation_id IS NOT NULL THEN
        UPDATE public.coupon_reservations
           SET order_id = v_order_id
         WHERE id = p_coupon_reservation_id
           AND coupon_id = v_coupon_id
           AND status = 'reserved'
           AND expires_at > NOW()
           AND order_id IS NULL;
        GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
        IF v_rows_updated = 0 THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_RACE: reservation could not be attached to this order';
        END IF;
    END IF;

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


-- ============================================================================
-- Coupon reservation capacity guard
-- ============================================================================
-- The gateway's previous read-then-insert check was racy: concurrent requests
-- could both observe the final remaining use and both reserve it. Serialize
-- all reservations for a coupon on its row. current_uses counts committed
-- uses; active 'reserved' rows count pending uses.
CREATE OR REPLACE FUNCTION public.enforce_coupon_reservation_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_active BOOLEAN;
    v_expires TIMESTAMPTZ;
    v_max_uses INTEGER;
    v_current_uses INTEGER;
    v_reserved INTEGER;
    v_self_reserved INTEGER := 0;
    v_exclude_reservation_id UUID;
BEGIN
    IF NEW.status IS DISTINCT FROM 'reserved' THEN
        RETURN NEW;
    END IF;
    IF (TG_OP = 'INSERT' AND NEW.order_id IS NOT NULL) OR NEW.expires_at <= NOW() THEN
        RAISE EXCEPTION 'INVALID_COUPON_RESERVATION: new reservations must be unexpired and unlinked';
    END IF;

    -- An UPDATE of an already-active reservation does not consume another
    -- unit of capacity. Exclude that same row from the existing-row count.
    IF TG_OP = 'UPDATE' THEN
        v_exclude_reservation_id := OLD.id;
        IF OLD.status = 'reserved'
           AND OLD.coupon_id = NEW.coupon_id
           AND OLD.expires_at > NOW() THEN
            v_self_reserved := 1;
        END IF;
    END IF;

    SELECT c.is_active, c.expires_at, c.max_uses, COALESCE(c.current_uses, 0)
      INTO v_active, v_expires, v_max_uses, v_current_uses
    FROM public.coupons c
    WHERE c.id = NEW.coupon_id
    FOR UPDATE;

    IF NOT FOUND OR NOT v_active OR (v_expires IS NOT NULL AND v_expires <= NOW()) THEN
        RAISE EXCEPTION 'COUPON_NOT_AVAILABLE: cannot reserve an inactive, expired or unknown coupon';
    END IF;

    UPDATE public.coupon_reservations cr
       SET status = 'expired'
     WHERE cr.coupon_id = NEW.coupon_id
       AND cr.status = 'reserved'
       AND cr.expires_at <= NOW()
       AND cr.order_id IS NULL
       AND cr.id IS DISTINCT FROM v_exclude_reservation_id;

    IF v_max_uses IS NOT NULL THEN
        SELECT COUNT(*)::INTEGER
          INTO v_reserved
        FROM public.coupon_reservations cr
        WHERE cr.coupon_id = NEW.coupon_id
          AND cr.status = 'reserved'
          AND (cr.expires_at > NOW() OR cr.order_id IS NOT NULL);

        IF v_current_uses + v_reserved - v_self_reserved >= v_max_uses THEN
            RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED: coupon has no remaining reservation capacity';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_coupon_reservation_capacity ON public.coupon_reservations;
CREATE TRIGGER trg_coupon_reservation_capacity
BEFORE INSERT OR UPDATE OF coupon_id, status, expires_at, order_id ON public.coupon_reservations
FOR EACH ROW EXECUTE FUNCTION public.enforce_coupon_reservation_capacity();

REVOKE ALL ON FUNCTION public.enforce_coupon_reservation_capacity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_coupon_reservation_capacity() TO service_role;

-- Preserve the existing coupon saga API but align its row-lock ordering with
-- checkout/reservation creation: coupon row first, reservation row second.
-- This avoids the reservation->coupon inversion in the earlier implementation.
CREATE OR REPLACE FUNCTION public.commit_coupon_for_order(
  p_order_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_reservation UUID;
    v_coupon UUID;
    v_updated_coupon UUID;
    v_order_status TEXT;
    v_payment_status TEXT;
BEGIN
    -- Serialize payment collection against order cancellation/expiry first.
    SELECT o.coupon_reservation_id, o.status, o.payment_status
      INTO v_reservation, v_order_status, v_payment_status
      FROM public.orders o
     WHERE o.id = p_order_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'outcome', 'order_not_found');
    END IF;
    IF v_order_status = 'CANCELLED' THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'order_cancelled');
    END IF;
    IF v_payment_status NOT IN ('PAID', 'COD_PAID') THEN
        RETURN jsonb_build_object('success', FALSE, 'outcome', 'payment_not_collected');
    END IF;
    IF v_reservation IS NULL THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'no_coupon');
    END IF;

    -- All writers needing both rows use order -> coupon -> reservation order.
    SELECT cr.coupon_id
      INTO v_coupon
      FROM public.coupon_reservations cr
     WHERE cr.id = v_reservation;

    IF v_coupon IS NULL THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_committed');
    END IF;

    PERFORM 1
      FROM public.coupons c
     WHERE c.id = v_coupon
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'COUPON_NOT_FOUND_FOR_RESERVATION: %', v_coupon;
    END IF;

    UPDATE public.coupon_reservations
       SET status = 'used'
     WHERE id = v_reservation
       AND status = 'reserved'
    RETURNING coupon_id INTO v_updated_coupon;

    IF v_updated_coupon IS NULL THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_committed');
    END IF;

    UPDATE public.coupons
       SET current_uses = COALESCE(current_uses, 0) + 1
     WHERE id = v_updated_coupon;

    RETURN jsonb_build_object(
        'success', TRUE,
        'outcome', 'committed',
        'coupon_id', v_updated_coupon
    );
END;
$$;

REVOKE ALL ON FUNCTION public.commit_coupon_for_order(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_coupon_for_order(UUID)
TO service_role;



-- Coupon-safe cancellation: release a pending reservation, or reverse the
-- committed use exactly once when the order had already been paid/collected.
-- Lock order is orders -> coupons -> coupon_reservations, matching payment
-- commit and avoiding reservation/coupon lock inversion.
CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_stock(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_auth_uid UUID := auth.uid();
    v_status TEXT;
    v_payment_status TEXT;
    v_reservation UUID;
    v_coupon UUID;
    v_reservation_status TEXT;
    v_owner BOOLEAN;
BEGIN
    SELECT o.status,
           o.payment_status,
           o.coupon_reservation_id,
           (v_auth_uid IS NULL OR EXISTS (
               SELECT 1
                 FROM public.customers c
                WHERE c.id = o.customer_id
                  AND c.user_id = v_auth_uid
           ))
      INTO v_status, v_payment_status, v_reservation, v_owner
      FROM public.orders o
     WHERE o.id = p_order_id
       FOR UPDATE;

    IF NOT FOUND OR NOT v_owner THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_found');
    END IF;

    IF v_status NOT IN ('PENDING_HARVEST', 'IN_VERIFICATION') THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_cancellable');
    END IF;

    IF v_reservation IS NOT NULL THEN
        SELECT cr.coupon_id, cr.status
          INTO v_coupon, v_reservation_status
          FROM public.coupon_reservations cr
         WHERE cr.id = v_reservation;

        IF FOUND AND v_coupon IS NOT NULL THEN
            PERFORM 1
              FROM public.coupons c
             WHERE c.id = v_coupon
               FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'COUPON_NOT_FOUND_FOR_RESERVATION: %', v_coupon;
            END IF;

            UPDATE public.coupon_reservations
               SET status = 'expired'
             WHERE id = v_reservation
               AND status IN ('reserved', 'used');

            -- Only a previously committed coupon use is decremented.
            -- Pending reservations consume capacity but not current_uses.
            IF v_reservation_status = 'used' THEN
                UPDATE public.coupons
                   SET current_uses = GREATEST(COALESCE(current_uses, 0) - 1, 0)
                 WHERE id = v_coupon;
            END IF;
        END IF;
    END IF;

    UPDATE public.orders
       SET status = 'CANCELLED',
           cancelled_at = COALESCE(cancelled_at, NOW()),
           payment_status = CASE
               WHEN payment_status = 'PENDING' THEN 'FAILED'
               ELSE payment_status
           END
     WHERE id = p_order_id;

    UPDATE public.products p
       SET available_quantity = p.available_quantity + oi.quantity
      FROM public.order_items oi
     WHERE oi.order_id = p_order_id
       AND oi.product_id = p.id;

    RETURN jsonb_build_object('success', TRUE);
END;
$$;


-- Reopen a committed COD coupon claim when an administrator undoes cash
-- collection. The current COD_PENDING order remains linked to its reservation;
-- the use counter is decremented and the same reservation returns to reserved.
-- Lock order: order -> coupon -> reservation (same as commit/cancel).
CREATE OR REPLACE FUNCTION public.undo_cod_collected_order(
    p_order_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_reservation UUID;
    v_coupon UUID;
    v_reservation_status TEXT;
    v_payment_method TEXT;
    v_payment_status TEXT;
    v_updated_at TIMESTAMPTZ;
    v_order_status TEXT;
    v_updated_coupon UUID;
BEGIN
    -- Serialize undo against collection, cancellation and coupon commit.
    SELECT o.coupon_reservation_id, o.payment_method, o.payment_status, o.updated_at, o.status
      INTO v_reservation, v_payment_method, v_payment_status, v_updated_at, v_order_status
      FROM public.orders o
     WHERE o.id = p_order_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_found');
    END IF;
    IF v_order_status = 'CANCELLED' THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_cancelled');
    END IF;
    IF v_payment_method <> 'COD' OR v_payment_status <> 'COD_PAID' THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'invalid_cod_payment_state');
    END IF;
    IF v_updated_at < NOW() - INTERVAL '24 hours' THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'undo_window_expired');
    END IF;

    IF v_reservation IS NOT NULL THEN
        SELECT cr.coupon_id, cr.status
          INTO v_coupon, v_reservation_status
          FROM public.coupon_reservations cr
         WHERE cr.id = v_reservation;

        IF NOT FOUND OR v_coupon IS NULL THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_MISSING: order % references missing reservation %',p_order_id,v_reservation;
        END IF;

        PERFORM 1
          FROM public.coupons c
         WHERE c.id = v_coupon
           FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'COUPON_NOT_FOUND_FOR_RESERVATION: %',v_coupon;
        END IF;

        IF v_reservation_status = 'used' THEN
            UPDATE public.coupons
               SET current_uses = GREATEST(COALESCE(current_uses, 0) - 1, 0)
             WHERE id = v_coupon;

            UPDATE public.coupon_reservations
               SET status = 'reserved',
                   expires_at = GREATEST(expires_at,NOW() + INTERVAL '30 minutes')
             WHERE id = v_reservation
               AND status = 'used'
               AND order_id = p_order_id
            RETURNING coupon_id INTO v_updated_coupon;

            IF v_updated_coupon IS NULL THEN
                RAISE EXCEPTION 'COUPON_UNDO_RACE: committed reservation could not be reopened';
            END IF;
        ELSIF v_reservation_status <> 'reserved' THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_NOT_REOPENABLE: state=%',v_reservation_status;
        END IF;
    END IF;

    UPDATE public.orders
       SET payment_status = 'COD_PENDING',
           updated_at = NOW()
     WHERE id = p_order_id
       AND payment_status = 'COD_PAID';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'COD_UNDO_RACE: payment state changed before undo completed';
    END IF;

    UPDATE public.escrow_ledger
       SET status = 'REVERSED',
           processed_at = NOW(),
           updated_at = NOW()
     WHERE order_id = p_order_id
       AND type = 'ESCROW_HOLD'
       AND status = 'PENDING';

    RETURN jsonb_build_object('success', TRUE, 'outcome', 'undone');
END;
$$;

REVOKE ALL ON FUNCTION public.undo_cod_collected_order(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.undo_cod_collected_order(UUID)
TO service_role;

REVOKE ALL ON FUNCTION public.cancel_order_and_restore_stock(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID)
TO service_role;


DROP FUNCTION IF EXISTS public.process_guest_checkout(
    TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB
);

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
    p_items             JSONB DEFAULT '[]'::JSONB,
    p_coupon_reservation_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
    v_product_unit    TEXT;
    v_cart_subtotal   NUMERIC := 0;
    v_coupon_id       UUID;
    v_coupon_type     TEXT;
    v_coupon_value    NUMERIC;
    v_coupon_min      NUMERIC;
    v_coupon_max_uses INTEGER;
    v_coupon_uses     INTEGER;
    v_coupon_active   BOOLEAN;
    v_coupon_expires  TIMESTAMPTZ;
    v_active_reserves INTEGER := 0;
    v_res_coupon_id   UUID;
    v_res_status      TEXT;
    v_res_expires     TIMESTAMPTZ;
    v_res_order_id    UUID;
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
            IF p_coupon_reservation_id IS NOT NULL THEN
                UPDATE public.coupon_reservations
                   SET status = 'expired'
                 WHERE id = p_coupon_reservation_id
                   AND status = 'reserved'
                   AND order_id IS NULL;
            END IF;
            RETURN v_existing_order;
        END IF;
    END IF;



    -- The guest RPC is service_role-only, but still enforces the same checkout
    -- limits as the public gateway contract. No browser can invoke this path.
    IF COALESCE(p_farmer_tip, 0) < 0 OR COALESCE(p_farmer_tip, 0) > 5000 THEN
        RAISE EXCEPTION 'INVALID_TIP: farmer tip must be between 0 and 5000 paise';
    END IF;
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'EMPTY_CART: p_items must be a non-empty JSON array';
    END IF;
    IF jsonb_array_length(p_items) > 50 THEN
        RAISE EXCEPTION 'TOO_MANY_ITEMS: checkout supports at most 50 cart lines';
    END IF;

    -- Lock real catalogue rows in deterministic order and mirror PriceResolver
    -- quantity rules (kg quarter-step; other units whole; max 1000 per line).
    FOR v_item IN
        SELECT je.value
          FROM jsonb_array_elements(p_items) AS je
         ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;
        IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 1000 THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: quantity must be > 0 and <= 1000 (got %)', v_qty;
        END IF;
        IF v_product_id IS NOT NULL THEN
            SELECT p.unit
              INTO v_product_unit
              FROM public.products p
             WHERE p.id = v_product_id
               FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'PRODUCT_NOT_FOUND: %', v_product_id;
            END IF;
        ELSE
            v_product_unit := 'kg'; -- non-production mock-only path
        END IF;

        IF LOWER(COALESCE(v_product_unit, 'kg')) IN ('kg', 'kilogram') THEN
            IF (v_qty * 4) <> FLOOR(v_qty * 4) THEN
                RAISE EXCEPTION 'INVALID_QUANTITY: kilogram quantity must be a multiple of 0.25';
            END IF;
        ELSIF v_qty <> FLOOR(v_qty) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY_FOR_UNIT: % products require whole-unit quantities', v_product_unit;
        END IF;
        v_cart_subtotal := v_cart_subtotal + ROUND(v_qty * COALESCE((v_item->>'price_locked')::INTEGER, 0));
    END LOOP;

    -- Coupon reservation verification for the legacy guest COD RPC. Limited-
    -- use capacity is allocated by the server-side gateway reservation insert;
    -- this function confirms the ID matches the coupon and attaches it inside
    -- the same transaction as the order.
    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        SELECT c.id, c.discount_type, c.discount_value, c.min_order_value,
               c.max_uses, COALESCE(c.current_uses, 0), c.is_active, c.expires_at
          INTO v_coupon_id, v_coupon_type, v_coupon_value, v_coupon_min,
               v_coupon_max_uses, v_coupon_uses, v_coupon_active, v_coupon_expires
          FROM public.coupons c
         WHERE c.code = UPPER(TRIM(p_discount_code))
           FOR UPDATE;

        IF FOUND AND v_coupon_active AND (v_coupon_expires IS NULL OR v_coupon_expires > NOW())
           AND v_cart_subtotal >= COALESCE(v_coupon_min, 0) THEN
            IF v_coupon_max_uses IS NOT NULL THEN
                IF p_coupon_reservation_id IS NULL THEN
                    RAISE EXCEPTION 'COUPON_RESERVATION_REQUIRED: limited-use coupon requires a server-created reservation';
                END IF;
                SELECT cr.coupon_id, cr.status, cr.expires_at, cr.order_id
                  INTO v_res_coupon_id, v_res_status, v_res_expires, v_res_order_id
                  FROM public.coupon_reservations cr
                 WHERE cr.id = p_coupon_reservation_id
                   FOR UPDATE;
                IF NOT FOUND
                   OR v_res_coupon_id IS DISTINCT FROM v_coupon_id
                   OR v_res_status IS DISTINCT FROM 'reserved'
                   OR v_res_expires <= NOW()
                   OR v_res_order_id IS NOT NULL THEN
                    RAISE EXCEPTION 'INVALID_COUPON_RESERVATION: reservation is expired, consumed, linked or mismatched';
                END IF;
                SELECT COUNT(*)::INTEGER
                  INTO v_active_reserves
                  FROM public.coupon_reservations cr
                 WHERE cr.coupon_id = v_coupon_id
                   AND cr.status = 'reserved'
                   AND (cr.expires_at > NOW() OR cr.order_id IS NOT NULL);
                IF v_coupon_uses + v_active_reserves > v_coupon_max_uses THEN
                    RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED: coupon has no remaining capacity';
                END IF;
            ELSIF p_coupon_reservation_id IS NOT NULL THEN
                RAISE EXCEPTION 'UNEXPECTED_COUPON_RESERVATION: unlimited-use coupon must not consume a reservation';
            END IF;
        ELSIF p_coupon_reservation_id IS NOT NULL THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_NOT_APPLICABLE: coupon is inactive, expired, unknown or below minimum';
        END IF;
    ELSIF p_coupon_reservation_id IS NOT NULL THEN
        RAISE EXCEPTION 'COUPON_RESERVATION_NOT_APPLICABLE: reservation supplied without coupon code';
    END IF;

    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        v_discount_result := public.validate_discount(p_discount_code, p_total_amount::NUMERIC);
        IF (v_discount_result->>'valid')::boolean THEN
            v_discount_amount := (v_discount_result->>'discount_amount')::INTEGER;
        END IF;
    END IF;

    INSERT INTO public.customers AS customers (full_name, phone_number, address, status, user_id)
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
        coupon_code, coupon_reservation_id
    ) VALUES (
        v_customer_id, p_customer_name, p_customer_phone, p_customer_address,
        p_total_amount, p_farmer_tip, p_razorpay_order_id, p_request_ip,
        p_cluster_id, p_payment_method, p_payment_status, p_idempotency_key,
        NULLIF(TRIM(COALESCE(p_discount_code, '')), ''), p_coupon_reservation_id
    )
    RETURNING id INTO v_order_id;

    IF p_coupon_reservation_id IS NOT NULL THEN
        UPDATE public.coupon_reservations
           SET order_id = v_order_id
         WHERE id = p_coupon_reservation_id
           AND coupon_id = v_coupon_id
           AND status = 'reserved'
           AND expires_at > NOW()
           AND order_id IS NULL;
        GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
        IF v_rows_updated = 0 THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_RACE: reservation could not be attached to guest order';
        END IF;
    END IF;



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


REVOKE EXECUTE ON FUNCTION public.process_guest_checkout(
    TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, UUID
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_guest_checkout(
    TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, UUID
) TO service_role;

REVOKE EXECUTE ON FUNCTION public.process_checkout(
    INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, UUID
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_checkout(
    INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, UUID
) TO authenticated, service_role;

$$;

REVOKE ALL ON FUNCTION public.undo_cod_collected_order(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.undo_cod_collected_order(UUID)
TO service_role;

REVOKE ALL ON FUNCTION public.cancel_order_and_restore_stock(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID)
TO service_role;


DROP FUNCTION IF EXISTS public.process_guest_checkout(
    TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB
);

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
    p_items             JSONB DEFAULT '[]'::JSONB,
    p_coupon_reservation_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
    v_product_unit    TEXT;
    v_cart_subtotal   NUMERIC := 0;
    v_coupon_id       UUID;
    v_coupon_type     TEXT;
    v_coupon_value    NUMERIC;
    v_coupon_min      NUMERIC;
    v_coupon_max_uses INTEGER;
    v_coupon_uses     INTEGER;
    v_coupon_active   BOOLEAN;
    v_coupon_expires  TIMESTAMPTZ;
    v_active_reserves INTEGER := 0;
    v_res_coupon_id   UUID;
    v_res_status      TEXT;
    v_res_expires     TIMESTAMPTZ;
    v_res_order_id    UUID;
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
            IF p_coupon_reservation_id IS NOT NULL THEN
                UPDATE public.coupon_reservations
                   SET status = 'expired'
                 WHERE id = p_coupon_reservation_id
                   AND status = 'reserved'
                   AND order_id IS NULL;
            END IF;
            RETURN v_existing_order;
        END IF;
    END IF;



    -- The guest RPC is service_role-only, but still enforces the same checkout
    -- limits as the public gateway contract. No browser can invoke this path.
    IF COALESCE(p_farmer_tip, 0) < 0 OR COALESCE(p_farmer_tip, 0) > 5000 THEN
        RAISE EXCEPTION 'INVALID_TIP: farmer tip must be between 0 and 5000 paise';
    END IF;
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'EMPTY_CART: p_items must be a non-empty JSON array';
    END IF;
    IF jsonb_array_length(p_items) > 50 THEN
        RAISE EXCEPTION 'TOO_MANY_ITEMS: checkout supports at most 50 cart lines';
    END IF;

    -- Lock real catalogue rows in deterministic order and mirror PriceResolver
    -- quantity rules (kg quarter-step; other units whole; max 1000 per line).
    FOR v_item IN
        SELECT je.value
          FROM jsonb_array_elements(p_items) AS je
         ORDER BY (je.value->>'product_id')
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;
        IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 1000 THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: quantity must be > 0 and <= 1000 (got %)', v_qty;
        END IF;
        IF v_product_id IS NOT NULL THEN
            SELECT p.unit
              INTO v_product_unit
              FROM public.products p
             WHERE p.id = v_product_id
               FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'PRODUCT_NOT_FOUND: %', v_product_id;
            END IF;
        ELSE
            v_product_unit := 'kg'; -- non-production mock-only path
        END IF;

        IF LOWER(COALESCE(v_product_unit, 'kg')) IN ('kg', 'kilogram') THEN
            IF (v_qty * 4) <> FLOOR(v_qty * 4) THEN
                RAISE EXCEPTION 'INVALID_QUANTITY: kilogram quantity must be a multiple of 0.25';
            END IF;
        ELSIF v_qty <> FLOOR(v_qty) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY_FOR_UNIT: % products require whole-unit quantities', v_product_unit;
        END IF;
        v_cart_subtotal := v_cart_subtotal + ROUND(v_qty * COALESCE((v_item->>'price_locked')::INTEGER, 0));
    END LOOP;

    -- Coupon reservation verification for the legacy guest COD RPC. Limited-
    -- use capacity is allocated by the server-side gateway reservation insert;
    -- this function confirms the ID matches the coupon and attaches it inside
    -- the same transaction as the order.
    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        SELECT c.id, c.discount_type, c.discount_value, c.min_order_value,
               c.max_uses, COALESCE(c.current_uses, 0), c.is_active, c.expires_at
          INTO v_coupon_id, v_coupon_type, v_coupon_value, v_coupon_min,
               v_coupon_max_uses, v_coupon_uses, v_coupon_active, v_coupon_expires
          FROM public.coupons c
         WHERE c.code = UPPER(TRIM(p_discount_code))
           FOR UPDATE;

        IF FOUND AND v_coupon_active AND (v_coupon_expires IS NULL OR v_coupon_expires > NOW())
           AND v_cart_subtotal >= COALESCE(v_coupon_min, 0) THEN
            IF v_coupon_max_uses IS NOT NULL THEN
                IF p_coupon_reservation_id IS NULL THEN
                    RAISE EXCEPTION 'COUPON_RESERVATION_REQUIRED: limited-use coupon requires a server-created reservation';
                END IF;
                SELECT cr.coupon_id, cr.status, cr.expires_at, cr.order_id
                  INTO v_res_coupon_id, v_res_status, v_res_expires, v_res_order_id
                  FROM public.coupon_reservations cr
                 WHERE cr.id = p_coupon_reservation_id
                   FOR UPDATE;
                IF NOT FOUND
                   OR v_res_coupon_id IS DISTINCT FROM v_coupon_id
                   OR v_res_status IS DISTINCT FROM 'reserved'
                   OR v_res_expires <= NOW()
                   OR v_res_order_id IS NOT NULL THEN
                    RAISE EXCEPTION 'INVALID_COUPON_RESERVATION: reservation is expired, consumed, linked or mismatched';
                END IF;
                SELECT COUNT(*)::INTEGER
                  INTO v_active_reserves
                  FROM public.coupon_reservations cr
                 WHERE cr.coupon_id = v_coupon_id
                   AND cr.status = 'reserved'
                   AND (cr.expires_at > NOW() OR cr.order_id IS NOT NULL);
                IF v_coupon_uses + v_active_reserves > v_coupon_max_uses THEN
                    RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED: coupon has no remaining capacity';
                END IF;
            ELSIF p_coupon_reservation_id IS NOT NULL THEN
                RAISE EXCEPTION 'UNEXPECTED_COUPON_RESERVATION: unlimited-use coupon must not consume a reservation';
            END IF;
        ELSIF p_coupon_reservation_id IS NOT NULL THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_NOT_APPLICABLE: coupon is inactive, expired, unknown or below minimum';
        END IF;
    ELSIF p_coupon_reservation_id IS NOT NULL THEN
        RAISE EXCEPTION 'COUPON_RESERVATION_NOT_APPLICABLE: reservation supplied without coupon code';
    END IF;

    IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
        v_discount_result := public.validate_discount(p_discount_code, p_total_amount::NUMERIC);
        IF (v_discount_result->>'valid')::boolean THEN
            v_discount_amount := (v_discount_result->>'discount_amount')::INTEGER;
        END IF;
    END IF;

    INSERT INTO public.customers AS customers (full_name, phone_number, address, status, user_id)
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
        coupon_code, coupon_reservation_id
    ) VALUES (
        v_customer_id, p_customer_name, p_customer_phone, p_customer_address,
        p_total_amount, p_farmer_tip, p_razorpay_order_id, p_request_ip,
        p_cluster_id, p_payment_method, p_payment_status, p_idempotency_key,
        NULLIF(TRIM(COALESCE(p_discount_code, '')), ''), p_coupon_reservation_id
    )
    RETURNING id INTO v_order_id;

    IF p_coupon_reservation_id IS NOT NULL THEN
        UPDATE public.coupon_reservations
           SET order_id = v_order_id
         WHERE id = p_coupon_reservation_id
           AND coupon_id = v_coupon_id
           AND status = 'reserved'
           AND expires_at > NOW()
           AND order_id IS NULL;
        GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
        IF v_rows_updated = 0 THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_RACE: reservation could not be attached to guest order';
        END IF;
    END IF;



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


REVOKE EXECUTE ON FUNCTION public.process_guest_checkout(
    TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, UUID
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_guest_checkout(
    TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, UUID
) TO service_role;

REVOKE EXECUTE ON FUNCTION public.process_checkout(
    INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, UUID
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_checkout(
    INTEGER, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, UUID
) TO authenticated, service_role;
