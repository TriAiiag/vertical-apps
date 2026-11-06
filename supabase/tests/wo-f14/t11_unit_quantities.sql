-- WO-F14 T11: SQL quantity rules match PriceResolver by product unit.
-- T11a: 0.25 of a bunch is rejected.
-- T11b: one whole bunch remains valid.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT;
BEGIN
    v_key := 'wof14-t11a-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 250, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333334","quantity":0.25,"price_locked":1000,"name":"Spinach Bunch"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t11a','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t11a','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t11b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 1000, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333334","quantity":1,"price_locked":1000,"name":"Spinach Bunch"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t11b','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t11b','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE a record; b record; v_qty NUMERIC;
BEGIN
    SELECT * INTO a FROM wof14_calls WHERE key='wof14-t11a';
    IF a.status='RAISED' AND a.detail LIKE '%INVALID_QUANTITY_FOR_UNIT%' THEN
        RAISE NOTICE 'VERDICT|T11a|PASS|fractional bunch quantity rejected: %',a.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T11a|FAIL|fractional non-kg quantity was not rejected: status=% detail=%',a.status,a.detail;
    END IF;

    SELECT * INTO b FROM wof14_calls WHERE key='wof14-t11b';
    IF b.status='SUCCEEDED' THEN
        SELECT quantity INTO v_qty FROM order_items WHERE order_id=b.detail::uuid;
        IF v_qty=1 THEN
            RAISE NOTICE 'VERDICT|T11b|PASS|whole bunch quantity accepted';
        ELSE
            RAISE NOTICE 'VERDICT|T11b|FAIL|stored whole-unit quantity=%',v_qty;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T11b|FAIL|whole bunch checkout rejected: %',b.detail;
    END IF;
END $$;
