-- WO-F14 T15: guest service-role checkout links finite-use coupon reservations atomically.
-- T15a: finite-use coupon cannot be consumed by guest RPC without reservation.
-- T15b: valid reservation is attached to both order and reservation in the same transaction.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_key TEXT;
BEGIN
    v_key := 'wof14-t15a-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Buyer',
            p_customer_phone := '+919000000077',
            p_customer_address := 'Guest Address, Test',
            p_total_amount := 4750,
            p_farmer_tip := 0,
            p_payment_method := 'COD',
            p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_discount_code := 'WOF14GUEST',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t15a','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t15a','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;

DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14GUEST';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t15-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;

DO $$
DECLARE v_order UUID; v_key TEXT; v_reservation UUID;
BEGIN
    SELECT detail::uuid INTO v_reservation FROM wof14_calls
    WHERE key='wof14-t15-res' AND status='SUCCEEDED';
    v_key := 'wof14-t15b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_guest_checkout(
            p_customer_name := 'Guest Buyer',
            p_customer_phone := '+919000000077',
            p_customer_address := 'Guest Address, Test',
            p_total_amount := 4750,
            p_farmer_tip := 0,
            p_payment_method := 'COD',
            p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_discount_code := 'WOF14GUEST',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_reservation);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t15b','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t15b','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE a record; b record; v_order UUID; v_res UUID; v_order_res UUID; v_res_order UUID;
BEGIN
    SELECT * INTO a FROM wof14_calls WHERE key='wof14-t15a';
    IF a.status='RAISED' AND a.detail LIKE '%COUPON_RESERVATION_REQUIRED%' THEN
        RAISE NOTICE 'VERDICT|T15a|PASS|guest RPC cannot use a limited coupon without reservation';
    ELSE
        RAISE NOTICE 'VERDICT|T15a|FAIL|guest limited-coupon bypass: status=% detail=%',a.status,a.detail;
    END IF;

    SELECT * INTO b FROM wof14_calls WHERE key='wof14-t15b';
    IF b.status='SUCCEEDED' THEN
        v_order := b.detail::uuid;
        SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t15-res';
        SELECT coupon_reservation_id INTO v_order_res FROM public.orders WHERE id=v_order;
        SELECT order_id INTO v_res_order FROM public.coupon_reservations WHERE id=v_res;
        IF v_order_res=v_res AND v_res_order=v_order THEN
            RAISE NOTICE 'VERDICT|T15b|PASS|guest order and reservation are atomically linked';
        ELSE
            RAISE NOTICE 'VERDICT|T15b|FAIL|guest reservation linkage mismatch order_ref=% reservation_order=%',v_order_res,v_res_order;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T15b|FAIL|guest checkout with valid reservation failed: %',b.detail;
    END IF;
END $$;
