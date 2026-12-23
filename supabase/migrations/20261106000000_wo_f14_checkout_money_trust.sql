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
--   * process_guest_checkout remains service_role-only (the trusted
--     gateway; tested by T09) and keeps the legacy mock-item path for
--     non-production carts — but its trust boundary is now ALIGNED with the
--     authenticated rail (adversarial review F-5): the payment rail and
--     initial state are derived (never caller-asserted), a COD order cannot
--     bind a gateway id, and for catalogue-backed carts — every production
--     cart, since PriceResolver rejects mock items in production before the
--     gateway calls this RPC — the stored total is cross-checked against the
--     catalogue-authoritative recomputation (PRICE_MISMATCH fail-closed).
--     Only dev-only mock carts still persist gateway-computed money, by
--     design and documented here. The previous non-atomic post-checkout
--     linkage (gateway UPDATE + AFTER UPDATE trigger) is removed; both RPCs
--     are now the only linkers.
--
-- ADVERSARIAL REVIEW HARDENING (pre-PR, chair-directed independent review):
--   * F-1 lock discipline: the whole money-write family now shares ONE lock
--     order — [orders] -> products (sorted by product_id) -> coupons ->
--     coupon_reservations. cancel_order_and_restore_stock previously took
--     the coupon row BEFORE restoring stock, deadlocking a concurrent
--     checkout sharing a product and a coupon (deterministic reproduction:
--     T17). It now restores stock first, in stable product_id order.
--   * F-2 atomic COD collection: new service_role-only collect_cod_order
--     performs the guarded COD_PENDING->COD_PAID flip + coupon commit
--     (current_uses+1) + ESCROW_HOLD upsert in ONE transaction; the admin
--     route previously logged-and-continued on coupon/escrow failure while
--     reporting success (over-redemption risk; missing holds after
--     re-collection). A RELEASED escrow hold hard-fails re-collection.
--   * F-5 guest trust boundary: see the process_guest_checkout note above.
--   * F-6 Razorpay capture atomicity (chair review round 3): the payment-verify
--     and webhook routes previously flipped PENDING -> PAID in one write and
--     committed the coupon reservation in a SECOND call, logging failures
--     while still reporting success (fail-open). A linked reservation does
--     NOT free capacity at expiry (the capacity trigger counts order-linked
--     rows regardless of expires_at), so a failed commit left a paid order
--     with a stranded 'reserved' row and coupons.current_uses undercounted.
--     New service_role-only capture_razorpay_payment performs the guarded
--     payment flip AND the coupon commit in ONE transaction, serves as the
--     idempotent replay/reconciliation entry for already-PAID orders (the
--     duplicate paths now retry the coupon leg instead of skipping it), and
--     commit_coupon_for_order itself now reports reservation states
--     explicitly: 'used' -> verified already_committed; anything other than
--     a linked 'reserved' row is a hard, named exception — never a silent
--     'already_committed'.
--   * F-7 COD-paid cancellation (chair review round 3): cancelling a
--     COD_PAID order used to leave payment_status='COD_PAID' with a PENDING
--     escrow hold on a CANCELLED row — an unresolved money state. The cancel
--     RPC now REFUSES to cancel collected-cash orders unless the caller
--     explicitly opts into the refund lane (p_refund_collected_cash). With
--     the flag, one transaction cancels the order, moves payment_status to
--     REFUND_INITIATED (the admin refund lane's lock state, legal under
--     orders_payment_status_allowed), REVERSES the capture-time escrow hold
--     (the same terminal closure undo_cod_collected_order writes; a RELEASED
--     hold — farmer already paid — refuses the cancellation), and reverses
--     the committed coupon use. Stock/coupon reversal and the existing
--     PENDING -> FAILED hygiene are unchanged.
--   * F-8 COD collection stage (chair review round 3): collect_cod_order
--     only accepts cash collection once the order reached a delivery/
--     collection stage (OUT_FOR_DELIVERY or COMPLETED). Collecting while the
--     order is still pre-verification made the inconsistent terminal state
--     'CANCELLED + COD_PAID + PENDING hold' reachable via early collection
--     followed by cancellation; the stage guard closes that path at the
--     source (the refund-flagged cancel above closes the residual window).
--   * F-9 guest canonical line persistence (chair review round 3): the guest
--     RPC recomputed a catalogue-authoritative subtotal but still persisted
--     order_items.price_locked / product_name from the caller's JSON for
--     catalogue-backed lines (a service-role caller could submit a correct
--     grand total with tampered line prices that stuck). The pass-2 insert
--     now persists products.price_per_unit / products.name for every
--     catalogue line; only the documented non-production mock path keeps
--     caller-supplied line values.
-- ============================================================================

-- The previous identities must be removed; otherwise PostgREST may see
-- overlapping overloads when the new optional parameters are omitted.
-- 42725-safe (.agents/AGENTS.md §2, dynamic catalog introspection): a
-- hardcoded signature only drops the identity this branch knows about; a
-- deployed database may carry an unexpected overload that would survive
-- the drop and collide with the new definition. Discover every overload
-- through pg_proc and drop it by its catalog identity.
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid AS fn_oid,
               pg_get_function_identity_arguments(p.oid) AS ident_args
          FROM pg_catalog.pg_proc p
          JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname = 'process_checkout'
    LOOP
        EXECUTE format('DROP FUNCTION public.process_checkout(%s)', r.ident_args);
    END LOOP;
END
$$;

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

    -- Lock the customer row FIRST — the existing-customer leg of the shared
    -- discipline (customer -> products -> coupons -> reservations). A plain
    -- read here left this branch's first customers lock at the counters
    -- UPDATE (after the product loop), deadlocking against the guest
    -- customer-first upsert on the same phone (review round 5, NF-1;
    -- deterministic regression T23a).
    SELECT id, full_name, phone_number, address
      INTO v_customer_id, v_customer_name, v_customer_phone, v_customer_address
    FROM public.customers
    WHERE user_id = auth.uid()
    LIMIT 1
    FOR UPDATE;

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
        ORDER BY (je.value->>'product_id')::UUID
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
                      -- Linked (order-attached) reservations consume capacity
                      -- exactly as the trigger and the guest path count it
                      -- (F-6 semantics; review round 5, NF-3).
                      AND (cr.expires_at > NOW() OR cr.order_id IS NOT NULL);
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
        ORDER BY (je.value->>'product_id')::UUID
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
    v_res_status TEXT;
    v_res_order_id UUID;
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

    -- F-6 (chair review round 3): a missing reservation row is a data
    -- integrity anomaly for an order that references one, NOT evidence of
    -- a completed commit. The previous body returned 'already_committed'
    -- here, which could misreport an expired/invalid reservation as a
    -- successful commit. Fail explicit and named instead.
    IF NOT FOUND THEN
        RAISE EXCEPTION 'COUPON_RESERVATION_MISSING: order % references reservation % which does not exist', p_order_id, v_reservation;
    END IF;

    PERFORM 1
      FROM public.coupons c
     WHERE c.id = v_coupon
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'COUPON_NOT_FOUND_FOR_RESERVATION: %', v_coupon;
    END IF;

    -- Re-read the reservation state under its row lock (family lock order:
    -- orders -> coupons -> coupon_reservations) and branch EXPLICITLY.
    SELECT cr.status, cr.order_id
      INTO v_res_status, v_res_order_id
      FROM public.coupon_reservations cr
     WHERE cr.id = v_reservation
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'COUPON_RESERVATION_MISSING: order % references reservation % which does not exist', p_order_id, v_reservation;
    END IF;

    IF v_res_status = 'used' THEN
        -- Truthful already_committed: the reservation IS in the used state.
        -- A 'used' row linked to a DIFFERENT order is an anomaly, not a no-op.
        IF v_res_order_id IS DISTINCT FROM p_order_id THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_NOT_LINKED: reservation % is committed to order % (called for order %)', v_reservation, v_res_order_id, p_order_id;
        END IF;
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_committed');
    ELSIF v_res_status = 'reserved' THEN
        IF v_res_order_id IS DISTINCT FROM p_order_id THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_NOT_LINKED: reservation % is linked to order % (called for order %)', v_reservation, v_res_order_id, p_order_id;
        END IF;
        -- Linked reservations consume coupon capacity even after expires_at
        -- (the capacity trigger counts order-linked rows regardless of
        -- expiry), so committing the linked reservation of a PAID order —
        -- even a time-expired one — is the reconciliation that keeps
        -- coupons.current_uses truthful. It never grants extra capacity.
        UPDATE public.coupon_reservations
           SET status = 'used'
         WHERE id = v_reservation
           AND status = 'reserved'
        RETURNING coupon_id INTO v_updated_coupon;

        IF v_updated_coupon IS NULL THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_COMMIT_RACE: reservation state changed before the commit completed';
        END IF;

        UPDATE public.coupons
           SET current_uses = COALESCE(current_uses, 0) + 1
         WHERE id = v_updated_coupon;

        RETURN jsonb_build_object(
            'success', TRUE,
            'outcome', 'committed',
            'coupon_id', v_updated_coupon
        );
    ELSE
        -- 'expired' / any other state: an invalid reservation must FAIL
        -- explicitly (F-6). Reporting success here would let a paid order
        -- keep an uncounted coupon use.
        RAISE EXCEPTION 'COUPON_RESERVATION_NOT_COMMITTABLE: reservation % of order % is in state % — only a linked reserved/used reservation can be committed', v_reservation, p_order_id, v_res_status;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.commit_coupon_for_order(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_coupon_for_order(UUID)
TO service_role;


-- ============================================================================
-- Atomic Razorpay payment capture (adversarial review F-6, chair round 3)
-- ============================================================================
-- payment-verify and the payment.captured webhook previously performed the
-- guarded PENDING -> PAID flip in one write and the coupon commit in a second
-- call, treating a commit failure as non-fatal. That was wrong twice over:
--   * the order stayed PAID with its coupon use never counted — and a
--     linked reservation does NOT free capacity at expiry (the capacity
--     trigger counts order-linked rows regardless of expires_at), so the
--     "it expires after 30 min and frees capacity" reasoning was false;
--   * the already-PAID replay paths returned success without ever retrying
--     the coupon leg, so a transient failure was never repaired.
-- capture_razorpay_payment makes the payment transition and the coupon
-- commit ONE transaction, and doubles as the idempotent reconciliation
-- entry: replaying it against an already-PAID order retries (or verifies)
-- the coupon commit. Domain refusals return jsonb outcomes; data-integrity
-- anomalies raise named exceptions that abort the WHOLE transaction — a
-- PENDING order can never end up PAID with an uncommitable coupon.
-- Lock order: orders -> coupons -> coupon_reservations (family discipline).
-- service_role only (both callers are trusted gateway routes).
CREATE OR REPLACE FUNCTION public.capture_razorpay_payment(
    p_order_id            UUID,
    p_razorpay_payment_id TEXT,
    p_captured_amount     INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_reservation       UUID;
    v_coupon            UUID;
    v_updated_coupon    UUID;
    v_res_status        TEXT;
    v_res_order_id      UUID;
    v_payment_method    TEXT;
    v_payment_status    TEXT;
    v_order_status      TEXT;
    v_total             INTEGER;
    v_existing_payment  TEXT;
    v_outcome           TEXT;
    v_coupon_outcome    TEXT := 'no_coupon';
    v_overpaid          BOOLEAN := FALSE;
BEGIN
    SELECT o.coupon_reservation_id, o.payment_method, o.payment_status,
           o.status, o.total_amount, o.razorpay_payment_id
      INTO v_reservation, v_payment_method, v_payment_status,
           v_order_status, v_total, v_existing_payment
      FROM public.orders o
     WHERE o.id = p_order_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_found');
    END IF;
    IF v_payment_method <> 'RAZORPAY' THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'not_a_razorpay_order');
    END IF;
    IF v_order_status = 'CANCELLED' THEN
        -- Captured money on a dead order: the caller must alert ops and run
        -- the refund flow; this RPC must never resurrect the order.
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_cancelled');
    END IF;

    -- Amount reconciliation when the caller passes the captured amount
    -- (both rails do since review round 6: the webhook reads it from the
    -- signed payload; payment-verify fetches it server-to-server).
    -- Underpayment never marks PAID; overpayment is flagged for the caller
    -- to alert on (same semantics as the previous webhook checks).
    IF p_captured_amount IS NOT NULL THEN
        IF p_captured_amount < v_total THEN
            RETURN jsonb_build_object(
                'success', FALSE, 'reason', 'underpayment',
                'captured_amount', p_captured_amount, 'order_total', v_total
            );
        END IF;
        v_overpaid := p_captured_amount > v_total;
    END IF;

    IF v_payment_status = 'PENDING' THEN
        UPDATE public.orders
           SET payment_status = 'PAID',
               razorpay_payment_id = COALESCE(razorpay_payment_id, p_razorpay_payment_id),
               updated_at = NOW()
         WHERE id = p_order_id
           AND payment_status = 'PENDING';
        IF NOT FOUND THEN
            RAISE EXCEPTION 'CAPTURE_RACE: payment state changed before the capture completed';
        END IF;
        v_outcome := 'captured';
    ELSIF v_payment_status = 'PAID' THEN
        -- Idempotent replay / durable reconciliation: repair a missing
        -- payment id, then (below) retry or verify the coupon commit.
        IF p_razorpay_payment_id IS NOT NULL AND v_existing_payment IS NULL THEN
            UPDATE public.orders
               SET razorpay_payment_id = p_razorpay_payment_id,
                   updated_at = NOW()
             WHERE id = p_order_id
               AND payment_status = 'PAID';
        END IF;
        v_outcome := 'already_paid';
    ELSE
        RETURN jsonb_build_object(
            'success', FALSE, 'reason', 'invalid_payment_state',
            'payment_status', v_payment_status
        );
    END IF;

    -- Coupon commit inside the SAME transaction, with the explicit state
    -- machine of commit_coupon_for_order (F-6): truthfully idempotent for
    -- a linked 'used' row; committed for a linked 'reserved' row (even a
    -- time-expired one — it consumed capacity the whole time); named
    -- exceptions for anything else. An exception aborts the payment flip.
    IF v_reservation IS NOT NULL THEN
        SELECT cr.coupon_id
          INTO v_coupon
          FROM public.coupon_reservations cr
         WHERE cr.id = v_reservation;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_MISSING: order % references reservation % which does not exist', p_order_id, v_reservation;
        END IF;

        PERFORM 1
          FROM public.coupons c
         WHERE c.id = v_coupon
           FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'COUPON_NOT_FOUND_FOR_RESERVATION: %', v_coupon;
        END IF;

        SELECT cr.status, cr.order_id
          INTO v_res_status, v_res_order_id
          FROM public.coupon_reservations cr
         WHERE cr.id = v_reservation
           FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_MISSING: order % references reservation % which does not exist', p_order_id, v_reservation;
        END IF;

        IF v_res_status = 'used' THEN
            IF v_res_order_id IS DISTINCT FROM p_order_id THEN
                RAISE EXCEPTION 'COUPON_RESERVATION_NOT_LINKED: reservation % is committed to order % (called for order %)', v_reservation, v_res_order_id, p_order_id;
            END IF;
            v_coupon_outcome := 'already_committed';
        ELSIF v_res_status = 'reserved' THEN
            IF v_res_order_id IS DISTINCT FROM p_order_id THEN
                RAISE EXCEPTION 'COUPON_RESERVATION_NOT_LINKED: reservation % is linked to order % (called for order %)', v_reservation, v_res_order_id, p_order_id;
            END IF;
            UPDATE public.coupon_reservations
               SET status = 'used'
             WHERE id = v_reservation
               AND status = 'reserved'
            RETURNING coupon_id INTO v_updated_coupon;
            IF v_updated_coupon IS NULL THEN
                RAISE EXCEPTION 'COUPON_RESERVATION_COMMIT_RACE: reservation state changed before the commit completed';
            END IF;
            UPDATE public.coupons
               SET current_uses = COALESCE(current_uses, 0) + 1
             WHERE id = v_updated_coupon;
            v_coupon_outcome := 'committed';
        ELSE
            RAISE EXCEPTION 'COUPON_RESERVATION_NOT_COMMITTABLE: reservation % of order % is in state % — only a linked reserved/used reservation can be committed', v_reservation, p_order_id, v_res_status;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'outcome', v_outcome,
        'coupon', v_coupon_outcome,
        'overpaid', v_overpaid,
        'order_id', p_order_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.capture_razorpay_payment(UUID, TEXT, INTEGER)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.capture_razorpay_payment(UUID, TEXT, INTEGER)
TO service_role;

COMMENT ON FUNCTION public.capture_razorpay_payment(UUID, TEXT, INTEGER) IS
'Atomic Razorpay capture: guarded PENDING->PAID flip + coupon-reservation commit (current_uses+1) in one transaction; idempotent replay retries/verifies the coupon leg for already-PAID orders; underpayment and every invalid reservation state fail explicit. service_role only.';



-- Coupon-safe cancellation: release a pending reservation, or reverse the
-- committed use exactly once when the order had already been paid/collected.
-- LOCK DISCIPLINE (adversarial review F-1): orders -> products (sorted by
-- product_id) -> coupons -> coupon_reservations — the SAME order
-- process_checkout / process_guest_checkout use (they lock products first,
-- then coupon, then reservation). The previous body restored stock AFTER
-- taking the coupon row, inverting the order against a concurrent checkout
-- sharing a product and a coupon: each transaction then holds exactly what
-- the other needs next and PostgreSQL aborts one with SQLSTATE 40P01
-- (reproduced deterministically — see T17). Restoring stock first, in
-- stable product_id order, removes the cycle; everything below runs in the
-- same single transaction, so the atomicity of the cancel is unchanged.
--
-- F-7 (chair review round 3): a COD_PAID order can no longer be cancelled
-- into an unresolved money state. Without the explicit refund flag the RPC
-- refuses (cod_cash_already_collected). With p_refund_collected_cash the
-- SAME transaction moves the collected cash into the refund lane
-- (payment_status COD_PAID -> REFUND_INITIATED — the admin refund lane's
-- lock state, legal under orders_payment_status_allowed), REVERSES the
-- capture-time ESCROW_HOLD (the terminal closure undo_cod_collected_order
-- writes; a RELEASED hold — the farmer was already paid — refuses the
-- cancellation outright), restores stock and reverses the committed coupon
-- use. The pre-existing PENDING -> FAILED hygiene for the online rail is
-- unchanged.
-- 42725-safe catalog-driven replacement (.agents/AGENTS.md §2): drop every
-- deployed overload of the cancel RPC by its pg_proc identity.
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid AS fn_oid,
               pg_get_function_identity_arguments(p.oid) AS ident_args
          FROM pg_catalog.pg_proc p
          JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname = 'cancel_order_and_restore_stock'
    LOOP
        EXECUTE format('DROP FUNCTION public.cancel_order_and_restore_stock(%s)', r.ident_args);
    END LOOP;
END
$$;

CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_stock(
    p_order_id UUID,
    p_refund_collected_cash BOOLEAN DEFAULT FALSE
)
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
    v_item RECORD;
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

    -- F-7: collected cash owns the money state from here on. Cancelling a
    -- COD_PAID order without explicitly entering the refund lane must not
    -- leave CANCELLED + COD_PAID + a PENDING escrow hold behind.
    IF v_payment_status = 'COD_PAID' THEN
        IF EXISTS (
            SELECT 1
              FROM public.escrow_ledger
             WHERE order_id = p_order_id
               AND type = 'ESCROW_HOLD'
               AND status = 'RELEASED'
        ) THEN
            RETURN jsonb_build_object('success', FALSE, 'reason', 'farmer_already_paid');
        END IF;

        IF NOT COALESCE(p_refund_collected_cash, FALSE) THEN
            RETURN jsonb_build_object(
                'success', FALSE,
                'reason', 'cod_cash_already_collected',
                'hint', 'pass p_refund_collected_cash := TRUE to cancel and move the collected cash into the refund lane'
            );
        END IF;
    END IF;

    -- Restore reserved stock FIRST, in stable product_id order (the same
    -- order checkout's first pass locks catalogue rows).
    FOR v_item IN
        SELECT oi.product_id, oi.quantity
          FROM public.order_items oi
         WHERE oi.order_id = p_order_id
           AND oi.product_id IS NOT NULL
         ORDER BY oi.product_id
    LOOP
        UPDATE public.products
           SET available_quantity = available_quantity + v_item.quantity
         WHERE id = v_item.product_id;
    END LOOP;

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

    -- F-7: reverse the capture-time escrow hold of a collected COD order.
    -- The release lane only pays COMPLETED orders, so a PENDING hold on a
    -- cancelled row would simply rot; REVERSED is the same terminal closure
    -- undo_cod_collected_order writes for an undone collection.
    IF v_payment_status = 'COD_PAID' THEN
        UPDATE public.escrow_ledger
           SET status = 'REVERSED',
               processed_at = NOW(),
               updated_at = NOW()
         WHERE order_id = p_order_id
           AND type = 'ESCROW_HOLD'
           AND status = 'PENDING';
    END IF;

    UPDATE public.orders
       SET status = 'CANCELLED',
           cancelled_at = COALESCE(cancelled_at, NOW()),
           payment_status = CASE
               WHEN payment_status = 'PENDING' THEN 'FAILED'
               -- F-7: collected cash enters the refund lane; the admin
               -- refund tooling / ops owns the physical cash return.
               WHEN payment_status = 'COD_PAID' THEN 'REFUND_INITIATED'
               ELSE payment_status
           END
     WHERE id = p_order_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'refund_initiated', (v_payment_status = 'COD_PAID')
    );
END;
$$;


-- ============================================================================
-- Atomic COD cash collection (adversarial review F-2)
-- ============================================================================
-- The admin route previously performed three SEPARATE operations: the guarded
-- COD_PENDING -> COD_PAID flip, then commit_coupon_for_order, then the
-- ESCROW_HOLD insert. A coupon or escrow failure was only logged while the
-- route still reported success:
--   * a failed coupon commit left a COLLECTED order whose real coupon use is
--     never counted in coupons.current_uses -> the limited-use coupon can be
--     redeemed again beyond max_uses (over-redemption);
--   * a failed (or duplicate, post-undo) ESCROW_HOLD insert left a collected
--     order with no active hold row: uq_escrow_hold_per_order is a partial
--     unique index on (order_id) WHERE type='ESCROW_HOLD', so re-collection
--     after undo hit a unique violation that the route swallowed.
-- collect_cod_order performs the complete collection in ONE transaction:
-- guarded payment flip + coupon commit (uses+1) + escrow hold upsert
-- (insert, or reopen a REVERSED hold; a RELEASED hold hard-fails — the
-- farmer was already paid). Lock order: order -> coupon -> reservation
-- (no product rows are touched). service_role only.
-- F-8 (chair review round 3): cash is only accepted once the order reached
-- a delivery/collection stage (OUT_FOR_DELIVERY or COMPLETED). Early
-- collection on a still-verified order made the inconsistent terminal
-- state 'CANCELLED + COD_PAID + PENDING hold' reachable; the stage guard
-- closes that path at the source.
CREATE OR REPLACE FUNCTION public.collect_cod_order(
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
    v_res_status TEXT;
    v_payment_method TEXT;
    v_payment_status TEXT;
    v_order_status TEXT;
    v_total INTEGER;
    v_hold_status TEXT;
BEGIN
    -- Serialize collection against undo, cancellation and coupon commit.
    SELECT o.coupon_reservation_id, o.payment_method, o.payment_status,
           o.status, o.total_amount
      INTO v_reservation, v_payment_method, v_payment_status,
           v_order_status, v_total
      FROM public.orders o
     WHERE o.id = p_order_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_found');
    END IF;
    IF v_order_status = 'CANCELLED' THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_cancelled');
    END IF;
    IF v_payment_method <> 'COD' THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'not_a_cod_order');
    END IF;
    IF v_payment_status = 'COD_PAID' THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_collected');
    END IF;
    IF v_payment_status <> 'COD_PENDING' THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'invalid_cod_payment_state');
    END IF;

    -- F-8: cash changes hands with the goods. Collecting while the order is
    -- still pre-verification is refused; the caller advances the order to a
    -- delivery/collection stage first (the admin status flow does).
    IF v_order_status NOT IN ('OUT_FOR_DELIVERY', 'COMPLETED') THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'reason', 'order_not_in_collection_stage',
            'order_status', v_order_status
        );
    END IF;

    -- The guarded transition (the route's optimistic lock, inside the tx).
    UPDATE public.orders
       SET payment_status = 'COD_PAID',
           updated_at = NOW()
     WHERE id = p_order_id
       AND payment_status = 'COD_PENDING';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'COD_COLLECT_RACE: payment state changed before collection completed';
    END IF;

    -- Coupon commit: order -> coupon -> reservation, identical discipline to
    -- commit_coupon_for_order. A reservation that is neither 'reserved' nor
    -- 'used' is an inconsistency that must BLOCK collection (the whole
    -- transaction rolls back — no partial state, unlike the old route).
    IF v_reservation IS NOT NULL THEN
        SELECT cr.coupon_id, cr.status
          INTO v_coupon, v_res_status
          FROM public.coupon_reservations cr
         WHERE cr.id = v_reservation;

        IF NOT FOUND OR v_coupon IS NULL THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_MISSING: order % references missing reservation %', p_order_id, v_reservation;
        END IF;

        IF v_res_status <> 'used' THEN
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
                RAISE EXCEPTION 'COUPON_RESERVATION_NOT_COLLECTABLE: reservation state=%', v_res_status;
            END IF;

            UPDATE public.coupons
               SET current_uses = COALESCE(current_uses, 0) + 1
             WHERE id = v_updated_coupon;
        END IF;
    END IF;

    -- Capture-time escrow hold: insert, or reopen the REVERSED hold written
    -- by a previous collect->undo cycle. A RELEASED hold (farmer already
    -- paid) must block re-collection instead of double-holding.
    INSERT INTO public.escrow_ledger (order_id, type, amount, status, metadata)
    VALUES (p_order_id, 'ESCROW_HOLD', v_total, 'PENDING',
            jsonb_build_object('rail', 'COD', 'written_by', 'collect_cod_order'))
    ON CONFLICT (order_id) WHERE type = 'ESCROW_HOLD'
    DO UPDATE SET status = 'PENDING',
                  amount = EXCLUDED.amount,
                  processed_at = NULL,
                  updated_at = NOW()
     WHERE public.escrow_ledger.status = 'REVERSED';

    SELECT status INTO v_hold_status
      FROM public.escrow_ledger
     WHERE order_id = p_order_id
       AND type = 'ESCROW_HOLD';
    IF v_hold_status IS DISTINCT FROM 'PENDING' THEN
        RAISE EXCEPTION 'COD_ESCROW_CONFLICT: escrow hold is % (released holds cannot be re-collected)', v_hold_status;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'outcome', 'collected',
        'payment_status', 'COD_PAID',
        'order_id', p_order_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.collect_cod_order(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.collect_cod_order(UUID)
TO service_role;

COMMENT ON FUNCTION public.collect_cod_order(UUID) IS
'Atomic COD cash collection: guarded COD_PENDING->COD_PAID + coupon reservation commit (current_uses+1) + ESCROW_HOLD upsert (reopens a REVERSED hold; a RELEASED hold fails) in one transaction; only accepted at a delivery/collection stage (OUT_FOR_DELIVERY/COMPLETED). service_role only.';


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
    v_hold_status TEXT;
    v_reversed_hold UUID;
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

    -- GPT r256 residual 1 (fail-closed escrow guard): lock and inspect the
    -- capture-time escrow hold BEFORE any order/coupon mutation. A RELEASED
    -- hold means the release lane already paid the farmer out of this
    -- order's cash; flipping the order back to COD_PENDING anyway would
    -- persist a COD_PENDING order against a RELEASED hold — a money-state
    -- contradiction that re-collection then trips over (COD_ESCROW_CONFLICT).
    -- Refuse up front instead of silently succeeding with an unreversed
    -- hold. A PENDING hold is the normal reversible case; a REVERSED hold
    -- is the collect->undo terminal state this RPC itself writes (reachable
    -- with COD_PAID only as a legacy anomaly; nothing to reverse, and
    -- re-collection reopens it); a missing row is a pre-escrow legacy order
    -- (nothing to reverse; re-collection inserts a fresh hold).
    -- Lock order stays order -> escrow, the same discipline as
    -- collect/cancel/release, so no new lock cycle is introduced.
    SELECT status INTO v_hold_status
      FROM public.escrow_ledger
     WHERE order_id = p_order_id
       AND type = 'ESCROW_HOLD'
       FOR UPDATE;

    IF v_hold_status = 'RELEASED' THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'reason', 'farmer_already_paid',
            'hint', 'escrow hold already released to payout; use the refund lane');
    END IF;
    IF v_hold_status IS NOT NULL
       AND v_hold_status NOT IN ('PENDING', 'REVERSED') THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'reason', 'escrow_hold_not_reversible',
            'hold_status', v_hold_status);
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

    -- Reverse exactly the PENDING hold verified and locked above. Under the
    -- escrow row lock the state cannot change between the guard and this
    -- update, so a zero-row reversal of a lock-verified PENDING hold is a
    -- bug, not a success — fail loud instead of reporting outcome='undone'
    -- with a hold left PENDING (GPT r256 residual 1).
    UPDATE public.escrow_ledger
       SET status = 'REVERSED',
           processed_at = NOW(),
           updated_at = NOW()
     WHERE order_id = p_order_id
       AND type = 'ESCROW_HOLD'
       AND status = 'PENDING'
    RETURNING id INTO v_reversed_hold;

    IF v_hold_status = 'PENDING' AND v_reversed_hold IS NULL THEN
        RAISE EXCEPTION 'COD_ESCROW_UNDO_RACE: pending hold not reversed under lock';
    END IF;

    RETURN jsonb_build_object('success', TRUE, 'outcome', 'undone');
END;
$$;

REVOKE ALL ON FUNCTION public.undo_cod_collected_order(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.undo_cod_collected_order(UUID)
TO service_role;

REVOKE ALL ON FUNCTION public.cancel_order_and_restore_stock(UUID, BOOLEAN)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID, BOOLEAN)
TO service_role;




-- 42725-safe catalog-driven replacement (.agents/AGENTS.md §2): drop every
-- deployed overload of the guest RPC by its pg_proc identity.
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid AS fn_oid,
               pg_get_function_identity_arguments(p.oid) AS ident_args
          FROM pg_catalog.pg_proc p
          JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname = 'process_guest_checkout'
    LOOP
        EXECUTE format('DROP FUNCTION public.process_guest_checkout(%s)', r.ident_args);
    END LOOP;
END
$$;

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
    v_server_price    INTEGER;
    v_server_name     TEXT;
    v_mock_subtotal   NUMERIC := 0;   -- non-production mock lines at caller price
    v_catalog_subtotal NUMERIC := 0;  -- catalogue lines at CANONICAL server price
    v_catalog_lines   INTEGER := 0;   -- per-line trust boundary (review round 6, NF-5)
    v_effective_subtotal NUMERIC := 0;
    v_method          TEXT;
    v_initial_status  TEXT;
    v_coupon_discount NUMERIC := 0;
    v_expected_total  INTEGER;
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

    -- GUEST TRUST BOUNDARY (adversarial review F-5): the rail and the initial
    -- payment state are DERIVED, never caller-asserted, and a COD guest order
    -- can never bind a Razorpay gateway id — the same invariants the
    -- authenticated process_checkout enforces. The persister always sends the
    -- matching initial status, so legitimate traffic is unchanged.
    v_method := COALESCE(p_payment_method, 'COD');
    IF v_method NOT IN ('COD', 'RAZORPAY') THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_METHOD: %', v_method;
    END IF;
    v_initial_status := CASE WHEN v_method = 'COD' THEN 'COD_PENDING' ELSE 'PENDING' END;
    IF p_payment_status IS NOT NULL AND p_payment_status <> v_initial_status THEN
        RAISE EXCEPTION 'PAYMENT_STATUS_NOT_CALLER_AUTHORIZED: guest checkout must begin in % (got %)', v_initial_status, p_payment_status;
    END IF;
    IF v_method = 'COD' AND p_razorpay_order_id IS NOT NULL THEN
        RAISE EXCEPTION 'COD_ORDER_CANNOT_BIND_GATEWAY_ID: a COD order never carries a Razorpay gateway order id (r128 C1)';
    END IF;

    -- LOCK ORDER CONTRACT (review round 4, P2): the authenticated
    -- process_checkout upserts the customer row (ON CONFLICT (phone_number)
    -- DO UPDATE takes the row lock) BEFORE locking product rows. The guest
    -- path previously locked products first and upserted the customer last,
    -- so a guest checkout racing an authenticated FIRST checkout on the same
    -- phone and product deadlocked (guest holds product, wants customer;
    -- auth holds customer, wants product; PostgreSQL aborts one with 40P01).
    -- Upsert the customer FIRST so both paths share the customer -> products
    -- -> coupons -> reservations discipline. The upsert is inside the same
    -- transaction: any later failure rolls it back with everything else.
    INSERT INTO public.customers AS customers (full_name, phone_number, address, status, user_id)
    VALUES (
        COALESCE(NULLIF(TRIM(p_customer_name), ''), 'Guest Customer'),
        p_customer_phone,
        COALESCE(NULLIF(TRIM(p_customer_address), ''), ''),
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

    -- Lock real catalogue rows in deterministic order and mirror PriceResolver
    -- quantity rules (kg quarter-step; other units whole; max 1000 per line).
    -- GUEST TRUST BOUNDARY (F-5): for catalogue-backed lines the price is read
    -- from the locked products row, so the server-side subtotal below is
    -- catalogue-authoritative — not the caller's price_locked. Lines without
    -- a product_id (the non-production mock path — PriceResolver rejects
    -- them in production before the gateway ever calls this RPC) keep the
    -- legacy caller price; since review round 6 (NF-5) they no longer
    -- disable the total cross-check for the rest of the cart — any cart
    -- containing a catalogue line validates that line canonically.
    FOR v_item IN
        SELECT je.value
          FROM jsonb_array_elements(p_items) AS je
         -- uuid-typed sort key: raw text ordering is client-controlled —
         -- mixed-case hex inverts lock order across sessions (review
         -- round 5, NF-2; mechanism regression T23b).
         ORDER BY (je.value->>'product_id')::UUID
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;
        IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 1000 THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: quantity must be > 0 and <= 1000 (got %)', v_qty;
        END IF;
        IF v_product_id IS NOT NULL THEN
            SELECT p.unit, p.price_per_unit
              INTO v_product_unit, v_server_price
              FROM public.products p
             WHERE p.id = v_product_id
               FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'PRODUCT_NOT_FOUND: %', v_product_id;
            END IF;
            IF v_server_price IS NULL OR v_server_price <= 0 THEN
                RAISE EXCEPTION 'PRODUCT_NOT_PRICED: %', v_product_id;
            END IF;
            v_catalog_subtotal := v_catalog_subtotal + ROUND(v_qty * v_server_price);
            v_catalog_lines := v_catalog_lines + 1;
        ELSE
            v_product_unit := 'kg'; -- non-production mock-only path
            v_mock_subtotal := v_mock_subtotal
                             + ROUND(v_qty * COALESCE((v_item->>'price_locked')::INTEGER, 0));
        END IF;

        IF LOWER(COALESCE(v_product_unit, 'kg')) IN ('kg', 'kilogram') THEN
            IF (v_qty * 4) <> FLOOR(v_qty * 4) THEN
                RAISE EXCEPTION 'INVALID_QUANTITY: kilogram quantity must be a multiple of 0.25';
            END IF;
        ELSIF v_qty <> FLOOR(v_qty) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY_FOR_UNIT: % products require whole-unit quantities', v_product_unit;
        END IF;
    END LOOP;

    -- Review round 6 (NF-5): the effective subtotal is per-line honest —
    -- canonical server prices for catalogue lines, caller prices only for
    -- non-production mock lines. A mixed cart can no longer borrow the
    -- mock lane's gateway-trust for its catalogue lines.
    v_effective_subtotal := v_catalog_subtotal + v_mock_subtotal;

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
           AND v_effective_subtotal >= COALESCE(v_coupon_min, 0) THEN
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

            -- GUEST TRUST BOUNDARY (F-5): re-derive the discount from the
            -- coupon row with the exact semantics of checkout-service.ts and
            -- process_checkout (percentage -> ROUND(subtotal*value/100),
            -- fixed -> value, clamped to the subtotal).
            v_coupon_discount := CASE WHEN v_coupon_type = 'percentage'
                THEN ROUND(v_effective_subtotal * COALESCE(v_coupon_value, 0) / 100)
                ELSE COALESCE(v_coupon_value, 0)
            END;
            v_coupon_discount := LEAST(v_coupon_discount, v_effective_subtotal);
            IF v_coupon_discount <> FLOOR(v_coupon_discount) THEN
                RAISE EXCEPTION 'COUPON_NOT_INTEGER_PAISE: coupon % resolves to a fractional paise amount', p_discount_code;
            END IF;
        ELSIF p_coupon_reservation_id IS NOT NULL THEN
            RAISE EXCEPTION 'COUPON_RESERVATION_NOT_APPLICABLE: coupon is inactive, expired, unknown or below minimum';
        END IF;
    ELSIF p_coupon_reservation_id IS NOT NULL THEN
        RAISE EXCEPTION 'COUPON_RESERVATION_NOT_APPLICABLE: reservation supplied without coupon code';
    END IF;

    -- GUEST TRUST BOUNDARY (F-5): for a catalogue-backed cart (every line
    -- references a real products row — always the case in production, where
    -- PriceResolver rejects mock items before the gateway calls this RPC)
    -- the stored total must equal the server-recomputed total. A service-role
    -- caller can no longer persist an arbitrary amount for real goods.
    -- Review round 6 (NF-5): the check is PER-LINE — any cart containing at
    -- least one catalogue line is validated (canonical prices for the
    -- catalogue lines, caller prices for the mock lines); only a PURE-mock
    -- cart (zero catalogue lines — impossible in production, where
    -- PriceResolver rejects mock items) keeps the legacy gateway-trusted
    -- total (dev-only path, documented above).
    IF v_catalog_lines > 0 THEN
        v_expected_total := (v_effective_subtotal - v_coupon_discount + COALESCE(p_farmer_tip, 0))::INTEGER;
        IF p_total_amount IS NULL OR p_total_amount <> v_expected_total THEN
            RAISE EXCEPTION 'PRICE_MISMATCH: guest caller total % does not match the server-computed total % (subtotal %, coupon discount %, tip %)', p_total_amount, v_expected_total, v_effective_subtotal, v_coupon_discount, COALESCE(p_farmer_tip, 0);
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
        coupon_code, coupon_reservation_id
    ) VALUES (
        v_customer_id, p_customer_name, p_customer_phone, p_customer_address,
        p_total_amount, p_farmer_tip, p_razorpay_order_id, p_request_ip,
        p_cluster_id, v_method, v_initial_status, p_idempotency_key,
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
        ORDER BY (je.value->>'product_id')::UUID
    LOOP
        v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;

        -- GUARD (P0-1): Positive dyadic quarter multiples allowed (0.25, 0.50, 0.75, 1.00...).
        IF v_qty IS NULL OR v_qty <= 0 OR (v_qty * 4) != FLOOR(v_qty * 4) THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be a positive multiple of 0.25 (got %)', v_qty;
        END IF;

        -- GUEST TRUST BOUNDARY (F-9, chair review round 3): catalogue-backed
        -- lines persist the CANONICAL products.price_per_unit and name — the
        -- caller's price_locked/name are purchase intent, never truth. A
        -- service-role caller submitting a correct grand total with a
        -- tampered line price (or name) must not be able to make the tampered
        -- value stick. Only the documented non-production mock path (no
        -- product_id) keeps the caller-supplied line values.
        IF v_product_id IS NOT NULL THEN
            SELECT p.price_per_unit, p.name
              INTO v_server_price, v_server_name
              FROM public.products p
             WHERE p.id = v_product_id;

            INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_locked)
            VALUES (v_order_id, v_product_id, v_server_name, v_qty, v_server_price);
        ELSE
            INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_locked)
            VALUES (v_order_id, NULL, v_item->>'name', v_qty, (v_item->>'price_locked')::INTEGER);
        END IF;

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


-- ═══════════════════════════════════════════════════════════════════════════
-- ══ REVIEW ROUND 5 (r254 multi-hat battery): family-wide lock discipline ══
-- ═══════════════════════════════════════════════════════════════════════════
-- Two pre-existing inventory-restore paths released product rows in plan
-- order (unsorted): fail_order_and_release_inventory (payment.failed
-- webhook leg, 20261009000000) and expire_unpaid_orders (the 30-minute
-- sweep, 20260913000000). Every other mutator in this family takes product
-- rows in ascending product_id order (F-1); these two are brought into the
-- same discipline with forward-only, catalog-driven replacements (protocol:
-- .agents/AGENTS.md §2 — discover every deployed overload through pg_proc
-- before installing the new identity). The mechanism regression T23b proves
-- why an unsorted/text-keyed ordering deadlocks while the shared uuid-keyed
-- order does not.

-- ─── fail_order_and_release_inventory: sorted, per-row stock restore ──────
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid AS fn_oid,
               pg_get_function_identity_arguments(p.oid) AS ident_args
          FROM pg_catalog.pg_proc p
          JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname = 'fail_order_and_release_inventory'
    LOOP
        EXECUTE format('DROP FUNCTION public.fail_order_and_release_inventory(%s)', r.ident_args);
    END LOOP;
END
$$;

CREATE FUNCTION public.fail_order_and_release_inventory(
  p_razorpay_order_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_order RECORD;
    v_item  RECORD;
BEGIN
    -- Row lock serializes this transition against concurrent captured /
    -- payment-verify / refund transitions on the same order.
    SELECT o.id, o.status, o.payment_status, o.coupon_reservation_id
      INTO v_order
      FROM public.orders o
     WHERE o.razorpay_order_id = p_razorpay_order_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'reason', 'order_not_found');
    END IF;

    IF v_order.payment_status <> 'PENDING' THEN
        RETURN jsonb_build_object(
            'success', TRUE,
            'outcome', 'already_terminal',
            'payment_status', v_order.payment_status
        );
    END IF;

    IF v_order.status = 'CANCELLED' THEN
        -- Another path already cancelled (and restored stock for) this
        -- order. Flipping payment_status is safe hygiene; restoring stock
        -- again would inflate inventory.
        UPDATE public.orders
           SET payment_status = 'FAILED'
         WHERE id = v_order.id
           AND payment_status = 'PENDING';

        IF v_order.coupon_reservation_id IS NOT NULL THEN
            UPDATE public.coupon_reservations
               SET status = 'expired'
             WHERE id = v_order.coupon_reservation_id
               AND status = 'reserved';
        END IF;

        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_cancelled');
    END IF;

    UPDATE public.orders
       SET payment_status = 'FAILED',
           status         = 'CANCELLED',
           cancelled_at   = COALESCE(cancelled_at, NOW())
     WHERE id = v_order.id
       AND payment_status = 'PENDING'
       AND status <> 'CANCELLED';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', TRUE, 'outcome', 'already_terminal');
    END IF;

    -- Stock restore: exactly once, in the same transaction as the flip,
    -- row-by-row in ascending product_id order (family-wide F-1
    -- discipline; round-5 overlay of the set-based restore).
    FOR v_item IN
        SELECT oi.product_id, oi.quantity
          FROM public.order_items oi
         WHERE oi.order_id = v_order.id
           AND oi.product_id IS NOT NULL
         ORDER BY oi.product_id
    LOOP
        UPDATE public.products
           SET available_quantity = available_quantity + v_item.quantity,
               updated_at = NOW()
         WHERE id = v_item.product_id;
    END LOOP;

    -- R2 failure leg: free the coupon capacity.
    IF v_order.coupon_reservation_id IS NOT NULL THEN
        UPDATE public.coupon_reservations
           SET status = 'expired'
         WHERE id = v_order.coupon_reservation_id
           AND status = 'reserved';
    END IF;

    RETURN jsonb_build_object('success', TRUE, 'outcome', 'failed');
END;
$$;

REVOKE ALL ON FUNCTION public.fail_order_and_release_inventory(TEXT)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_order_and_release_inventory(TEXT)
TO service_role;

-- ─── expire_unpaid_orders: sorted inventory restore in the sweep ──────────
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid AS fn_oid,
               pg_get_function_identity_arguments(p.oid) AS ident_args
          FROM pg_catalog.pg_proc p
          JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname = 'expire_unpaid_orders'
    LOOP
        EXECUTE format('DROP FUNCTION public.expire_unpaid_orders(%s)', r.ident_args);
    END LOOP;
END
$$;

CREATE FUNCTION public.expire_unpaid_orders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_order RECORD;
    v_item  RECORD;
    v_count INTEGER := 0;
BEGIN
    -- Target set per the CURRENT state contract (see the original
    -- 20260913000000 header): online-payment orders that never left the
    -- creation state inside the 30-minute payment window.
    FOR v_order IN
        SELECT o.id, o.coupon_reservation_id
        FROM public.orders o
        WHERE o.payment_method = 'RAZORPAY'
          AND o.payment_status = 'PENDING'
          AND o.status = 'PENDING_HARVEST'
          AND o.created_at < NOW() - INTERVAL '30 minutes'
        FOR UPDATE SKIP LOCKED
    LOOP
        -- Restore reserved inventory (cancel_order_and_restore_stock
        -- mechanics), now in ascending product_id order (F-1 discipline,
        -- round-5 overlay).
        FOR v_item IN
            SELECT product_id, quantity
            FROM public.order_items
            WHERE order_id = v_order.id
              AND product_id IS NOT NULL
            ORDER BY product_id
        LOOP
            UPDATE public.products
            SET available_quantity = available_quantity + v_item.quantity,
                updated_at = NOW()
            WHERE id = v_item.product_id;
        END LOOP;

        -- Kill the order in-vocabulary: CANCELLED + FAILED. Moving
        -- payment_status off 'PENDING' is what makes a late payment-verify
        -- fail cleanly with 409.
        UPDATE public.orders
        SET status = 'CANCELLED',
            payment_status = 'FAILED',
            updated_at = NOW()
        WHERE id = v_order.id;

        -- Release the coupon reservation the abandoned checkout holds
        -- (status guard keeps it idempotent).
        IF v_order.coupon_reservation_id IS NOT NULL THEN
            UPDATE public.coupon_reservations
            SET status = 'expired'
            WHERE id = v_order.coupon_reservation_id
              AND status = 'reserved';
        END IF;

        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.expire_unpaid_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_orders() TO service_role;

COMMENT ON FUNCTION public.expire_unpaid_orders() IS
'Payment-expiry sweep (M-1 fast lane, */15): expires RAZORPAY orders still PENDING_HARVEST+PENDING after 30 minutes — restores reserved inventory (ascending product_id, F-1 discipline), releases the coupon reservation, flips the order to CANCELLED+FAILED. Idempotent; FOR UPDATE SKIP LOCKED.';
