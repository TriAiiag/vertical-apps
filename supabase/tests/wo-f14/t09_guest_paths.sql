-- WO-F14 T09: guest checkout still works only through its intended
-- service-role path.
--   T09a: authenticated role -> process_guest_checkout must be DENIED (42501)
--   T09b: service_role     -> guest COD checkout succeeds
-- EXPECT baseline AND fix: PASS (authorization split unchanged).
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
BEGIN
    BEGIN
        PERFORM public.process_guest_checkout(
            p_customer_name := 'Attacker', p_customer_phone := '+919000000777',
            p_customer_address := 'Nowhere', p_total_amount := 6666, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := 'wof14-t09a',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333332","quantity":2,"price_locked":3333,"name":"Turmeric"}]');
        RAISE NOTICE 'VERDICT|T09a|FAIL|authenticated role executed process_guest_checkout';
    EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE 'VERDICT|T09a|PASS|denied to authenticated: % [%]', SQLERRM, SQLSTATE;
        WHEN OTHERS THEN
            RAISE NOTICE 'VERDICT|T09a|FAIL|unexpected error: % [%]', SQLERRM, SQLSTATE;
    END;
END $$;
RESET ROLE;

SET ROLE service_role;
DO $$
DECLARE v_order uuid; v_key text;
BEGIN
    v_key := 'wof14-t09b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Shopper', p_customer_phone := '+919000000555',
            p_customer_address := 'Village 5', p_total_amount := 6666, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333332","quantity":2,"price_locked":3333,"name":"Turmeric"}]');
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t09b', 'SUCCEEDED', v_order::text)
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t09b', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE c record; v_order uuid; v_pay text; v_total int;
BEGIN
    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t09b';
    IF c.status <> 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T09b|FAIL|service_role guest checkout failed: %', c.detail;
    ELSE
        v_order := c.detail::uuid;
        SELECT payment_status, total_amount INTO v_pay, v_total FROM orders WHERE id = v_order;
        IF v_pay = 'COD_PENDING' AND v_total = 6666 THEN
            RAISE NOTICE 'VERDICT|T09b|PASS|guest COD order % created via service_role (COD_PENDING, 6666p)', v_order;
        ELSE
            RAISE NOTICE 'VERDICT|T09b|FAIL|guest order % payment_status=% total=%', v_order, v_pay, v_total;
        END IF;
    END IF;
END $$;
