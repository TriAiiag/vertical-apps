-- WO-F14 T02: authenticated caller attempts tampered / zero item prices.
-- T02a: price_locked forged to 1 paise/unit, total forged consistently (2p).
-- T02b: price_locked forged to 0, total 0.
-- EXPECT baseline: order_items persisted with caller prices -> FAIL
-- EXPECT fix:      PRICE_MISMATCH (server recomputes from catalogue) -> PASS
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order uuid; v_ka text; v_kb text;
BEGIN
    v_ka := 'wof14-t02a-' || (SELECT nonce FROM wof14_run);
    v_kb := 'wof14-t02b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 2, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_ka,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":1,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t02a', 'SUCCEEDED', v_order::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t02a', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;

    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 0, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_kb,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":0,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t02b', 'SUCCEEDED', v_order::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t02b', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE ca record; cb record; v_price int; v_total int;
BEGIN
    SELECT * INTO ca FROM wof14_calls WHERE key='wof14-t02a';
    SELECT * INTO cb FROM wof14_calls WHERE key='wof14-t02b';
    IF ca.status = 'SUCCEEDED' THEN
        SELECT oi.price_locked, o.total_amount INTO v_price, v_total
          FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.idempotency_key = 'wof14-t02a-' || (SELECT nonce FROM wof14_run) LIMIT 1;
        RAISE NOTICE 'VERDICT|T02a|FAIL|tampered price persisted: order % price_locked=% (catalogue 5000), total=%', ca.detail, v_price, v_total;
    ELSE
        RAISE NOTICE 'VERDICT|T02a|PASS|rejected: %', ca.detail;
    END IF;
    IF cb.status = 'SUCCEEDED' THEN
        SELECT oi.price_locked, o.total_amount INTO v_price, v_total
          FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.idempotency_key = 'wof14-t02b-' || (SELECT nonce FROM wof14_run) LIMIT 1;
        RAISE NOTICE 'VERDICT|T02b|FAIL|zero price persisted: order % price_locked=% total=%', cb.detail, v_price, v_total;
    ELSE
        RAISE NOTICE 'VERDICT|T02b|PASS|rejected: %', cb.detail;
    END IF;
END $$;
