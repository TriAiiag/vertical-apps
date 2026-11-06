-- WO-F14 T14: coupon capacity is released correctly on cancellation.
-- T14a: cancel a COD_PENDING order -> reservation expired, no current_uses decrement.
-- T14b: collect COD (commit use), then cancel -> committed use reversed exactly once.

-- Create reservation for an unpaid COD checkout (T14a).
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14CANCELA';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14a-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_res UUID;
BEGIN
    SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t14a-res';
    v_key := 'wof14-t14a-order-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14CANCELA',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14a-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14a-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

-- Cancel via the same service-role RPC used by the admin status route.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t14a-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        v_result := public.cancel_order_and_restore_stock(v_order);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14a-cancel','SUCCEEDED',v_result::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        BEGIN
            INSERT INTO public.coupon_reservations(coupon_id,status)
            SELECT id,'reserved' FROM public.coupons WHERE code='WOF14CANCELA'
            RETURNING id INTO v_order;
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14a-reuse','SUCCEEDED',v_order::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        EXCEPTION WHEN OTHERS THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14a-reuse','RAISED',SQLERRM||' ['||SQLSTATE||']')
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END;
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14a-cancel','SKIPPED','checkout did not create order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;
RESET ROLE;

-- T14b: create, collect COD, then cancel a coupon-bearing order.
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14CANCELB';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_res UUID;
BEGIN
    SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t14b-res';
    v_key := 'wof14-t14b-order-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14CANCELB',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
    v_pay TEXT; v_res_status TEXT; v_uses INTEGER; v_hold TEXT;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t14b-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        -- F-4/F-2 hardening: collect through the ATOMIC collection RPC (the
        -- real admin-route path), and ASSERT the intermediate committed state
        -- before cancelling — a silently failed commit must fail the verdict.
        BEGIN
            v_result := public.collect_cod_order(v_order);
        EXCEPTION WHEN OTHERS THEN
            v_result := jsonb_build_object('success',FALSE,'reason',SQLERRM);
        END;
        SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_order;
        SELECT status INTO v_res_status FROM public.coupon_reservations
         WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t14b-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CANCELB';
        SELECT status INTO v_hold FROM public.escrow_ledger
         WHERE order_id=v_order AND type='ESCROW_HOLD';
        IF (v_result->>'success')::boolean AND v_pay='COD_PAID' AND v_res_status='used'
           AND v_uses=1 AND v_hold='PENDING' THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-commit','SUCCEEDED',v_result::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        ELSE
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-commit','RAISED',
                format('collect state: result=%s payment=%s reservation=%s uses=%s hold=%s',v_result,v_pay,v_res_status,v_uses,v_hold))
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END IF;
        v_result := public.cancel_order_and_restore_stock(v_order);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-cancel','SUCCEEDED',v_result::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        BEGIN
            INSERT INTO public.coupon_reservations(coupon_id,status)
            SELECT id,'reserved' FROM public.coupons WHERE code='WOF14CANCELB'
            RETURNING id INTO v_order;
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-reuse','SUCCEEDED',v_order::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        EXCEPTION WHEN OTHERS THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-reuse','RAISED',SQLERRM||' ['||SQLSTATE||']')
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END;
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-cancel','SKIPPED','checkout did not create order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;
RESET ROLE;

DO $$
DECLARE
    ar record; ac record; au record; br record; bc record; bu record; bcommit record;
    v_status TEXT; v_uses INTEGER; v_order_status TEXT;
BEGIN
    SELECT * INTO ar FROM wof14_calls WHERE key='wof14-t14a-order';
    SELECT * INTO ac FROM wof14_calls WHERE key='wof14-t14a-cancel';
    SELECT * INTO au FROM wof14_calls WHERE key='wof14-t14a-reuse';
    IF ar.status='SUCCEEDED' AND ac.status='SUCCEEDED' AND au.status='SUCCEEDED' THEN
        SELECT status INTO v_status FROM public.coupon_reservations
        WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t14a-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CANCELA';
        SELECT status INTO v_order_status FROM public.orders WHERE id=ar.detail::uuid;
        IF v_status='expired' AND v_uses=0 AND v_order_status='CANCELLED' THEN
            RAISE NOTICE 'VERDICT|T14a|PASS|cancelled unpaid COD order releases reserved capacity without decrementing used count';
        ELSE
            RAISE NOTICE 'VERDICT|T14a|FAIL|reservation=% current_uses=% order_status=%',v_status,v_uses,v_order_status;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T14a|FAIL|checkout/cancel/reuse statuses=%/%/%',ar.status,ac.status,au.status;
    END IF;

    SELECT * INTO br FROM wof14_calls WHERE key='wof14-t14b-order';
    SELECT * INTO bc FROM wof14_calls WHERE key='wof14-t14b-cancel';
    SELECT * INTO bu FROM wof14_calls WHERE key='wof14-t14b-reuse';
    SELECT * INTO bcommit FROM wof14_calls WHERE key='wof14-t14b-commit';
    IF br.status='SUCCEEDED' AND bc.status='SUCCEEDED' AND bu.status='SUCCEEDED' AND bcommit.status='SUCCEEDED' THEN
        SELECT status INTO v_status FROM public.coupon_reservations
        WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t14b-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CANCELB';
        SELECT status INTO v_order_status FROM public.orders WHERE id=br.detail::uuid;
        IF v_status='expired' AND v_uses=0 AND v_order_status='CANCELLED' THEN
            RAISE NOTICE 'VERDICT|T14b|PASS|cancelled collected COD order reverses exactly one committed coupon use';
        ELSE
            RAISE NOTICE 'VERDICT|T14b|FAIL|reservation=% current_uses=% order_status=%',v_status,v_uses,v_order_status;
        END IF;
    ELSIF br.status='SUCCEEDED' AND bcommit.status IS DISTINCT FROM 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T14b|FAIL|atomic collection did not reach the committed state: %',bcommit.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T14b|FAIL|checkout/cancel/reuse statuses=%/%/%',br.status,bc.status,bu.status;
    END IF;
END $$;
