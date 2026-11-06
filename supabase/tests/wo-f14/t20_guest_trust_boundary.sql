-- WO-F14 T20: the guest RPC's money trust boundary matches the authenticated rail.
-- T20a: a catalogue-backed guest cart with a TAMPERED total is rejected (PRICE_MISMATCH).
-- T20b: a caller-asserted payment_status ('PAID') is rejected — the initial
--       state is derived, never asserted.
-- T20c: a COD guest order cannot bind a Razorpay gateway order id.
-- T20d: the non-production mock-item path keeps the legacy behaviour
--       (gateway-trusted money) — dev-only, documented in the migration.
-- Baseline: a/b/c FAIL (the values persist verbatim); d PASSES.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_key TEXT;
BEGIN
    v_key := 'wof14-t20a-' || (SELECT nonce FROM wof14_run);
    BEGIN
        -- Catalogue price: turmeric 3333 x 2 = 6666. Send 6667 (1p tampered).
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Tamper', p_customer_phone := '+919000000882',
            p_customer_address := 'Village 20', p_total_amount := 6667, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333332","quantity":2,"price_locked":3333,"name":"Turmeric"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t20a','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t20a','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t20b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Forcer', p_customer_phone := '+919000000883',
            p_customer_address := 'Village 20', p_total_amount := 6666, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'PAID',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333332","quantity":2,"price_locked":3333,"name":"Turmeric"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t20b','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t20b','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t20c-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Rail Mixer', p_customer_phone := '+919000000884',
            p_customer_address := 'Village 20', p_total_amount := 6666, p_farmer_tip := 0,
            p_razorpay_order_id := 'order_WOF14GUESTCROSS',
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333332","quantity":2,"price_locked":3333,"name":"Turmeric"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t20c','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t20c','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t20d-' || (SELECT nonce FROM wof14_run);
    BEGIN
        -- Mock line (no product_id): the documented non-production path keeps
        -- the legacy gateway-trusted money (price_locked comes from the caller).
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Mock', p_customer_phone := '+919000000885',
            p_customer_address := 'Village 20', p_total_amount := 1234, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":null,"quantity":1,"price_locked":1234,"name":"Dev Mock Item"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t20d','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t20d','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE a record; b record; c record; d record;
    v_b_pay TEXT; v_c_gw TEXT; v_d_total INTEGER;
BEGIN
    SELECT * INTO a FROM wof14_calls WHERE key='wof14-t20a';
    IF a.status='RAISED' AND a.detail LIKE '%PRICE_MISMATCH%' THEN
        RAISE NOTICE 'VERDICT|T20a|PASS|guest tampered total rejected: %',a.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T20a|FAIL|guest tampered total persisted: status=% detail=%',a.status,a.detail;
    END IF;

    SELECT * INTO b FROM wof14_calls WHERE key='wof14-t20b';
    IF b.status='RAISED' AND b.detail LIKE '%PAYMENT_STATUS_NOT_CALLER_AUTHORIZED%' THEN
        SELECT payment_status INTO v_b_pay FROM public.orders
         WHERE customer_phone='+919000000883' AND idempotency_key LIKE 'wof14-t20b-%';
        IF v_b_pay IS NULL THEN
            RAISE NOTICE 'VERDICT|T20b|PASS|guest caller-asserted PAID rejected before any order row';
        ELSE
            RAISE NOTICE 'VERDICT|T20b|FAIL|order persisted with payment_status=%',v_b_pay;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T20b|FAIL|guest forced PAID persisted: status=% detail=%',b.status,b.detail;
    END IF;

    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t20c';
    IF c.status='RAISED' AND c.detail LIKE '%COD_ORDER_CANNOT_BIND_GATEWAY_ID%' THEN
        SELECT razorpay_order_id INTO v_c_gw FROM public.orders
         WHERE customer_phone='+919000000884' AND idempotency_key LIKE 'wof14-t20c-%';
        IF v_c_gw IS NULL THEN
            RAISE NOTICE 'VERDICT|T20c|PASS|guest COD order cannot bind a gateway order id';
        ELSE
            RAISE NOTICE 'VERDICT|T20c|FAIL|order persisted with gateway id=%',v_c_gw;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T20c|FAIL|guest COD+gateway binding persisted: status=% detail=%',c.status,c.detail;
    END IF;

    SELECT * INTO d FROM wof14_calls WHERE key='wof14-t20d';
    IF d.status='SUCCEEDED' THEN
        SELECT total_amount INTO v_d_total FROM public.orders WHERE id=d.detail::uuid;
        IF v_d_total = 1234 THEN
            RAISE NOTICE 'VERDICT|T20d|PASS|non-production mock cart keeps the legacy gateway-trusted path (total 1234p)';
        ELSE
            RAISE NOTICE 'VERDICT|T20d|FAIL|mock cart total=% (expected 1234)',v_d_total;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T20d|FAIL|mock cart rejected: %',d.detail;
    END IF;
END $$;
