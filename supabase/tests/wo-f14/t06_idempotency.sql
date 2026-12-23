-- WO-F14 T06: duplicate idempotency-key request is safe and deterministic.
-- Second identical call must return the SAME order id; exactly one order row.
-- EXPECT baseline AND fix: PASS.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_first uuid; v_second uuid; v_key text;
BEGIN
    v_key := 'wof14-t06-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_first := public.process_checkout(
            p_total_amount := 10500, p_farmer_tip := 500,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t06', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
        RETURN;
    END;
    BEGIN
        v_second := public.process_checkout(
            p_total_amount := 10500, p_farmer_tip := 500,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,  -- SAME key as the first call: replay is the point
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t06', 'SUCCEEDED', v_first::text||'|'||v_second::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t06', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE c record; v_count int; v_first uuid; v_second uuid;
BEGIN
    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t06';
    SELECT count(*) INTO v_count FROM orders WHERE idempotency_key='wof14-t06-' || (SELECT nonce FROM wof14_run);
    IF c.status = 'SUCCEEDED' THEN
        v_first  := split_part(c.detail,'|',1);
        v_second := split_part(c.detail,'|',2);
        IF v_first = v_second AND v_count = 1 THEN
            RAISE NOTICE 'VERDICT|T06|PASS|replay returned same order % ; rows for key = %', v_first, v_count;
        ELSE
            RAISE NOTICE 'VERDICT|T06|FAIL|first=% second=% rows=%', v_first, v_second, v_count;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T06|FAIL|idempotent checkout rejected: %', c.detail;
    END IF;
END $$;
