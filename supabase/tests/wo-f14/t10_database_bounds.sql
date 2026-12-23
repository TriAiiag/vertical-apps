-- WO-F14 T10: database enforces application-level monetary/cart bounds.
-- T10a: farmer tip must be 0..5000 paise (route schema max = 5000).
-- T10b: per-line quantity must be <=1000 (checkoutItemSchema max = 1000).
-- T10c: cart must contain <=50 lines (checkoutPayloadSchema max = 50).
-- T10d: a valid 0.25 kg line remains accepted.
-- T10e: the UI maximum tip of 5000 paise remains accepted.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE
    v_order UUID;
    v_key TEXT;
    v_items JSONB;
BEGIN
    v_key := 'wof14-t10a-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 15001, p_farmer_tip := 5001,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10a','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10a','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t10b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 100100, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333335","quantity":1001,"price_locked":100,"name":"Boundary Test KG"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10b','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10b','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    SELECT jsonb_agg(jsonb_build_object(
        'product_id','33333333-3333-3333-3333-333333333335',
        'quantity',1,'price_locked',100,'name','Boundary Test KG'
    )) INTO v_items FROM generate_series(1,51);
    v_key := 'wof14-t10c-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 5100, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_items := v_items);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10c','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10c','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t10d-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 1250, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":0.25,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10d','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10d','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t10e-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 10000, p_farmer_tip := 5000,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10e','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t10e','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE a record; b record; c record; d record; e record; v_qty NUMERIC;
BEGIN
    SELECT * INTO a FROM wof14_calls WHERE key='wof14-t10a';
    IF a.status='RAISED' AND a.detail LIKE '%INVALID_TIP%' THEN
        RAISE NOTICE 'VERDICT|T10a|PASS|tip above 5000 paise rejected: %',a.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T10a|FAIL|tip limit not enforced: status=% detail=%',a.status,a.detail;
    END IF;

    SELECT * INTO b FROM wof14_calls WHERE key='wof14-t10b';
    IF b.status='RAISED' AND b.detail LIKE '%INVALID_QUANTITY%' THEN
        RAISE NOTICE 'VERDICT|T10b|PASS|quantity above 1000 rejected: %',b.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T10b|FAIL|quantity maximum not enforced: status=% detail=%',b.status,b.detail;
    END IF;

    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t10c';
    IF c.status='RAISED' AND c.detail LIKE '%TOO_MANY_ITEMS%' THEN
        RAISE NOTICE 'VERDICT|T10c|PASS|51-line cart rejected: %',c.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T10c|FAIL|cart line maximum not enforced: status=% detail=%',c.status,c.detail;
    END IF;

    SELECT * INTO d FROM wof14_calls WHERE key='wof14-t10d';
    IF d.status='SUCCEEDED' THEN
        SELECT quantity INTO v_qty FROM order_items WHERE order_id=d.detail::uuid;
        IF v_qty=0.25 THEN
            RAISE NOTICE 'VERDICT|T10d|PASS|quarter-kilogram quantity remains valid';
        ELSE
            RAISE NOTICE 'VERDICT|T10d|FAIL|stored kg quantity=%',v_qty;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T10d|FAIL|valid 0.25 kg checkout rejected: %',d.detail;
    END IF;

    SELECT * INTO e FROM wof14_calls WHERE key='wof14-t10e';
    IF e.status='SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T10e|PASS|maximum supported 5000-paise tip accepted';
    ELSE
        RAISE NOTICE 'VERDICT|T10e|FAIL|maximum supported tip rejected: %',e.detail;
    END IF;
END $$;
