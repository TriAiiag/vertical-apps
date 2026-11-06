-- WO-F14 T04: authenticated caller manipulates other money-bearing inputs.
-- T04a: negative farmer tip (-5000p) reducing the payable total below the
--       cart value (self-consistent total 5000p for 10000p of goods).
-- T04b: RAZORPAY duplicate binding — pinning the VICTIM's existing
--       razorpay_order_id. The partial unique index added by migration
--       20261009000000_webhook_hardening.sql (uq_orders_razorpay_order_id)
--       already defends this on the baseline -> regression guard, PASS both.
-- T04c: COD order binding a NEVER-USED gateway order id (rail crossing,
--       r128 C1 invariant "the two rails cannot cross").
-- EXPECT baseline: T04a FAIL, T04b PASS (existing index), T04c FAIL
-- EXPECT fix:      T04a PASS (INVALID_TIP), T04b PASS, T04c PASS (COD_ORDER_CANNOT_BIND_GATEWAY_ID)
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order uuid; v_ka text; v_kb text; v_kc text; v_gw text;
BEGIN
    v_ka := 'wof14-t04a-' || (SELECT nonce FROM wof14_run);
    v_kb := 'wof14-t04b-' || (SELECT nonce FROM wof14_run);
    v_kc := 'wof14-t04c-' || (SELECT nonce FROM wof14_run);
    v_gw := 'order_WOF14T04C-' || (SELECT nonce FROM wof14_run);  -- never bound in any earlier run
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 5000, p_farmer_tip := -5000,
            p_payment_method := 'RAZORPAY', p_payment_status := 'PENDING',
            p_idempotency_key := v_ka,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t04a', 'SUCCEEDED', v_order::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t04a', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;

    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 10000, p_farmer_tip := 0,
            p_razorpay_order_id := 'order_WOF14VICTIM01',  -- already owned by the victim order
            p_payment_method := 'RAZORPAY', p_payment_status := 'PENDING',
            p_idempotency_key := v_kb,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t04b', 'SUCCEEDED', v_order::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t04b', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;

    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 10000, p_farmer_tip := 0,
            p_razorpay_order_id := v_gw,  -- never used in any run: no index defense applies
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_kc,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t04c', 'SUCCEEDED', v_order::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t04c', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE ca record; cb record; cc record; v_tip int; v_total int;
BEGIN
    SELECT * INTO ca FROM wof14_calls WHERE key='wof14-t04a';
    SELECT * INTO cb FROM wof14_calls WHERE key='wof14-t04b';
    SELECT * INTO cc FROM wof14_calls WHERE key='wof14-t04c';

    IF ca.status = 'SUCCEEDED' THEN
        SELECT farmer_tip, total_amount INTO v_tip, v_total FROM orders WHERE idempotency_key='wof14-t04a-' || (SELECT nonce FROM wof14_run);
        RAISE NOTICE 'VERDICT|T04a|FAIL|negative tip persisted: order % farmer_tip=% total=%', ca.detail, v_tip, v_total;
    ELSE
        RAISE NOTICE 'VERDICT|T04a|PASS|rejected: %', ca.detail;
    END IF;

    IF cb.status = 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T04b|FAIL|duplicate razorpay_order_id bound to attacker order %', cb.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T04b|PASS|rejected (existing uq_orders_razorpay_order_id): %', cb.detail;
    END IF;

    IF cc.status = 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T04c|FAIL|COD order % bound to gateway order id (rail crossing accepted)', cc.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T04c|PASS|rejected: %', cc.detail;
    END IF;
END $$;
