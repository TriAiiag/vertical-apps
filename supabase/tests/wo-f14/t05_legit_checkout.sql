-- WO-F14 T05: legitimate customer checkout must keep working and persist
-- SERVER-calculated values. These mirror exactly what the gateway sends
-- (checkout-service.ts -> order-persister.ts).
--   T05:  COD, 2x P1 @5000p + 500p tip = 10500p
--   T05b: percentage coupon parity — 2x P2 @3333p = 6666p, WOF14PCT10 10%
--         -> round(6666*10/100)=667p discount, +500p tip = 6499p
--   T05c: coupon min_order_value NOT met (WOF14BIGMIN min 100000p)
--         -> no discount, 6666+500 = 7166p
--   T05d: fixed coupon parity — WOF14FIXED 250p -> 6666-250+500 = 6916p
-- EXPECT baseline AND fix: PASS (behavior preserved; on fix the stored values
-- equal the server recomputation of the same numbers).
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order uuid; v_before numeric; v_after numeric;
        v_ka text; v_kb text; v_kc text; v_kd text;
BEGIN
    v_ka := 'wof14-t05-'  || (SELECT nonce FROM wof14_run);
    v_kb := 'wof14-t05b-' || (SELECT nonce FROM wof14_run);
    v_kc := 'wof14-t05c-' || (SELECT nonce FROM wof14_run);
    v_kd := 'wof14-t05d-' || (SELECT nonce FROM wof14_run);
    SELECT available_quantity INTO v_before FROM products WHERE id='33333333-3333-3333-3333-333333333331';
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 10500, p_farmer_tip := 500,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_ka,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
        SELECT available_quantity INTO v_after FROM products WHERE id='33333333-3333-3333-3333-333333333331';
        INSERT INTO wof14_calls (key,status,detail,num1,num2) VALUES ('wof14-t05', 'SUCCEEDED', v_order::text, v_before, v_after)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, num2=EXCLUDED.num2, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t05', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;
    SELECT available_quantity INTO v_before FROM products WHERE id='33333333-3333-3333-3333-333333333332';
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 6499, p_farmer_tip := 500,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_kb, p_discount_code := 'wof14pct10',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333332","quantity":2,"price_locked":3333,"name":"Turmeric"}]');
        SELECT available_quantity INTO v_after FROM products WHERE id='33333333-3333-3333-3333-333333333332';
        INSERT INTO wof14_calls (key,status,detail,num1,num2) VALUES ('wof14-t05b', 'SUCCEEDED', v_order::text, v_before, v_after)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, num2=EXCLUDED.num2, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t05b', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 7166, p_farmer_tip := 500,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_kc, p_discount_code := 'wof14bigmin',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333332","quantity":2,"price_locked":3333,"name":"Turmeric"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t05c', 'SUCCEEDED', v_order::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t05c', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 6916, p_farmer_tip := 500,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_kd, p_discount_code := 'WOF14FIXED',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333332","quantity":2,"price_locked":3333,"name":"Turmeric"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t05d', 'SUCCEEDED', v_order::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t05d', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE
    c record; v_order uuid; v_total int; v_tip int; v_pay text; v_st text;
    v_price int; v_pname text; v_qty numeric; v_coupon text;
    v_before numeric; v_after numeric; v_ok boolean; v_why text;
BEGIN
    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t05';
    v_ok := true; v_why := '';
    IF c.status <> 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T05|FAIL|legitimate checkout rejected: %', c.detail;
    ELSE
        SELECT total_amount, farmer_tip, payment_status, status, id INTO v_total, v_tip, v_pay, v_st, v_order
          FROM orders WHERE idempotency_key='wof14-t05-' || (SELECT nonce FROM wof14_run);
        SELECT price_locked, product_name, quantity INTO v_price, v_pname, v_qty
          FROM order_items WHERE order_id = v_order;
        v_before := c.num1; v_after := c.num2;
        IF v_total <> 10500 THEN v_ok := false; v_why := v_why||format('total=%s ', v_total); END IF;
        IF v_tip <> 500 THEN v_ok := false; v_why := v_why||format('tip=%s ', v_tip); END IF;
        IF v_pay <> 'COD_PENDING' THEN v_ok := false; v_why := v_why||format('payment_status=%s ', v_pay); END IF;
        IF v_st <> 'PENDING_HARVEST' THEN v_ok := false; v_why := v_why||format('status=%s ', v_st); END IF;
        IF v_price <> 5000 THEN v_ok := false; v_why := v_why||format('price_locked=%s ', v_price); END IF;
        IF v_qty <> 2 THEN v_ok := false; v_why := v_why||format('qty=%s ', v_qty); END IF;
        IF v_after <> v_before - 2 THEN v_ok := false; v_why := v_why||format('stock %s->%s ', v_before, v_after); END IF;
        IF v_ok THEN
            RAISE NOTICE 'VERDICT|T05|PASS|order % persisted: total=10500p tip=500p COD_PENDING item(price=5000 qty=2) stock %s->%s', v_order, v_before, v_after;
        ELSE
            RAISE NOTICE 'VERDICT|T05|FAIL|order % anomalies: %', v_order, v_why;
        END IF;
    END IF;

    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t05b';
    IF c.status <> 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T05b|FAIL|legitimate coupon checkout rejected: %', c.detail;
    ELSE
        SELECT total_amount, coupon_code INTO v_total, v_coupon FROM orders WHERE idempotency_key='wof14-t05b-' || (SELECT nonce FROM wof14_run);
        v_before := c.num1; v_after := c.num2;
        IF v_total = 6499 AND v_after = v_before - 2 THEN
            RAISE NOTICE 'VERDICT|T05b|PASS|coupon parity: 6666p - round(6666*10/100)=667p + 500p tip = %p (coupon_code=%)', v_total, v_coupon;
        ELSE
            RAISE NOTICE 'VERDICT|T05b|FAIL|expected 6499p, stored %p; stock %s->%s', v_total, v_before, v_after;
        END IF;
    END IF;

    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t05c';
    IF c.status <> 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T05c|FAIL|min-not-met coupon checkout rejected: %', c.detail;
    ELSE
        SELECT total_amount INTO v_total FROM orders WHERE idempotency_key='wof14-t05c-' || (SELECT nonce FROM wof14_run);
        IF v_total = 7166 THEN
            RAISE NOTICE 'VERDICT|T05c|PASS|min-not-met: no discount, 6666+500=%p', v_total;
        ELSE
            RAISE NOTICE 'VERDICT|T05c|FAIL|expected 7166p, stored %p', v_total;
        END IF;
    END IF;

    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t05d';
    IF c.status <> 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T05d|FAIL|fixed-coupon checkout rejected: %', c.detail;
    ELSE
        SELECT total_amount INTO v_total FROM orders WHERE idempotency_key='wof14-t05d-' || (SELECT nonce FROM wof14_run);
        IF v_total = 6916 THEN
            RAISE NOTICE 'VERDICT|T05d|PASS|fixed coupon parity: 6666 - 250 + 500 = %p', v_total;
        ELSE
            RAISE NOTICE 'VERDICT|T05d|FAIL|expected 6916p, stored %p', v_total;
        END IF;
    END IF;
END $$;
