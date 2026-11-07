-- WO-F14 T24 (review round 6, GPT finding 5 / NF-5): the guest mixed-cart
-- trust boundary is PER-LINE, not cart-wide.
-- T24a: an HONEST mixed cart (catalogue line + non-production mock line)
--       succeeds; the catalogue line persists its CANONICAL price (caller
--       line intent overridden) while the mock line keeps the caller price.
-- T24b: a mixed cart whose catalogue line price is TAMPERED — with the total
--       made consistent with the tampered price, so the old cart-wide mock
--       bypass would accept it — is rejected with PRICE_MISMATCH. The mock
--       line can no longer lend its gateway-trust to the catalogue line.
-- T24c: a PURE-mock cart (zero catalogue lines — the dev-only lane) keeps
--       the legacy gateway-trusted total (T20d parity: no global rejection
--       of legitimate mock carts).
-- Baseline (pre-round-6): a PASSES, b FAILS (the tampered mixed cart
-- persists verbatim), c PASSES.
SET ROLE service_role;
-- Dedicated fixture product (self-minted, rerun-safe): earlier suite files
-- consume the shared Turmeric fixture's stock, so T24 must not depend on it.
INSERT INTO public.products (id, farmer_id, name, price_per_unit, unit,
                             available_quantity, stock_available, is_active, category)
VALUES ('44444444-4444-4444-4444-444444444442',
        '22222222-2222-2222-2222-222222222222', 'T24 Mixed Cart Veg', 2500, 'kg',
        50.00, true, true, 'test')
ON CONFLICT (id) DO UPDATE SET available_quantity = 50.00;

DO $$
DECLARE v_order UUID; v_key TEXT;
BEGIN
    v_key := 'wof14-t24a-' || (SELECT nonce FROM wof14_run);
    BEGIN
        -- Catalogue 2 x 2500 (canonical) = 5000 + mock 1 x 777 = 5777. The
        -- catalogue line's caller price_locked is deliberately wrong (999):
        -- an honest TOTAL with a wrong line intent must persist canonically.
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Mixed Honest', p_customer_phone := '+919000000892',
            p_customer_address := 'Village 20', p_total_amount := 5777, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"44444444-4444-4444-4444-444444444442","quantity":2,"price_locked":999,"name":"Mixed Veg Intent"},{"product_id":null,"quantity":1,"price_locked":777,"name":"Dev Mock Box"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t24a','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t24a','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t24b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        -- Tampered catalogue line (price_locked 1111) with a total consistent
        -- with the TAMPERED price (2 x 1111 + 777 = 2999; the server truth is
        -- 2 x 2500 + 777 = 5777): the pre-round-6 cart-wide bypass accepted
        -- exactly this shape.
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Mixed Tamper', p_customer_phone := '+919000000893',
            p_customer_address := 'Village 20', p_total_amount := 2999, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"44444444-4444-4444-4444-444444444442","quantity":2,"price_locked":1111,"name":"Mixed Veg"},{"product_id":null,"quantity":1,"price_locked":777,"name":"Dev Mock Box"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t24b','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t24b','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t24c-' || (SELECT nonce FROM wof14_run);
    BEGIN
        -- Pure-mock cart with an arbitrary gateway total (1234 != 500+366):
        -- the documented dev-only lane is unchanged (no global rejection).
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Pure Mock', p_customer_phone := '+919000000894',
            p_customer_address := 'Village 20', p_total_amount := 1234, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":null,"quantity":1,"price_locked":500,"name":"Dev Mock A"},{"product_id":null,"quantity":2,"price_locked":366,"name":"Dev Mock B"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t24c','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t24c','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE a record; b record; c record;
    v_a_cat INTEGER; v_a_mock INTEGER; v_a_total INTEGER;
    v_b_order UUID; v_c_total INTEGER;
BEGIN
    SELECT * INTO a FROM wof14_calls WHERE key='wof14-t24a';
    IF a.status='SUCCEEDED' THEN
        SELECT (SELECT oi.price_locked FROM public.order_items oi
                 JOIN public.orders o ON o.id = oi.order_id
                WHERE o.customer_phone='+919000000892'
                  AND o.idempotency_key LIKE 'wof14-t24a-%'
                  AND oi.product_id IS NOT NULL LIMIT 1),
               (SELECT oi.price_locked FROM public.order_items oi
                 JOIN public.orders o ON o.id = oi.order_id
                WHERE o.customer_phone='+919000000892'
                  AND o.idempotency_key LIKE 'wof14-t24a-%'
                  AND oi.product_id IS NULL LIMIT 1),
               (SELECT o.total_amount FROM public.orders o
                WHERE o.customer_phone='+919000000892'
                  AND o.idempotency_key LIKE 'wof14-t24a-%' LIMIT 1)
          INTO v_a_cat, v_a_mock, v_a_total;
        IF v_a_cat = 2500 AND v_a_mock = 777 AND v_a_total = 5777 THEN
            RAISE NOTICE 'VERDICT|T24a|PASS|honest mixed cart persisted: catalogue line CANONICAL (2500, caller intent 999 overridden), mock line caller (777), total 5777';
        ELSE
            RAISE NOTICE 'VERDICT|T24a|FAIL|mixed cart rows wrong: cat=% mock=% total=%', v_a_cat, v_a_mock, v_a_total;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T24a|FAIL|honest mixed cart refused: status=% detail=%',a.status,a.detail;
    END IF;

    SELECT * INTO b FROM wof14_calls WHERE key='wof14-t24b';
    IF b.status='RAISED' AND b.detail LIKE '%PRICE_MISMATCH%' THEN
        SELECT id INTO v_b_order FROM public.orders
         WHERE customer_phone='+919000000893' AND idempotency_key LIKE 'wof14-t24b-%';
        IF v_b_order IS NULL THEN
            RAISE NOTICE 'VERDICT|T24b|PASS|tampered mixed-cart catalogue line rejected: % (no order row)',b.detail;
        ELSE
            RAISE NOTICE 'VERDICT|T24b|FAIL|tampered mixed cart persisted as %',v_b_order;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T24b|FAIL|tampered mixed cart accepted: status=% detail=%',b.status,b.detail;
    END IF;

    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t24c';
    IF c.status='SUCCEEDED' THEN
        SELECT total_amount INTO v_c_total FROM public.orders
         WHERE customer_phone='+919000000894' AND idempotency_key LIKE 'wof14-t24c-%' LIMIT 1;
        IF v_c_total = 1234 THEN
            RAISE NOTICE 'VERDICT|T24c|PASS|pure-mock dev lane unchanged: legacy gateway-trusted total 1234 persisted';
        ELSE
            RAISE NOTICE 'VERDICT|T24c|FAIL|pure-mock cart total=% (expected 1234)',v_c_total;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T24c|FAIL|pure-mock dev lane broken: status=% detail=%',c.status,c.detail;
    END IF;
END $$;
