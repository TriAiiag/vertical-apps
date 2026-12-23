-- WO-F14 T12: limited-use coupons require a DB-validated reservation.
-- T12a: direct authenticated checkout without a reservation is rejected.
-- T12b: a valid service-created reservation is accepted and linked atomically.
-- T12c: committed usage consumes capacity; a second reservation is rejected.
-- T12d: an expired reservation cannot be redeemed.
-- T12e: expired reservations release capacity for a new reservation.

-- T12a: direct RPC attempt with a finite-use coupon and no reservation.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT;
BEGIN
    v_key := 'wof14-t12a-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14LIMIT',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12a','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12a','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

-- Create a coupon reservation as the trusted application/service role.
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14LIMIT';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
EXCEPTION WHEN OTHERS THEN
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12-res','RAISED',SQLERRM||' ['||SQLSTATE||']')
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

-- T12b: authenticated caller presents the server-created reservation UUID.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_reservation UUID;
BEGIN
    SELECT detail::uuid INTO v_reservation FROM wof14_calls
    WHERE key='wof14-t12-res' AND status='SUCCEEDED';
    v_key := 'wof14-t12b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14LIMIT',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_reservation);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12b','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12b','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

-- Commit the reservation through the existing service-role coupon saga RPC.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t12b' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        -- Mirror the COD collection route: the reservation is committed only
        -- after COD_PENDING -> COD_PAID succeeds.
        UPDATE public.orders
           SET payment_status = 'COD_PAID'
         WHERE id = v_order
           AND payment_status = 'COD_PENDING';
        v_result := public.commit_coupon_for_order(v_order);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12-commit','SUCCEEDED',v_result::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12-commit','SKIPPED','T12b did not create an order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;

-- T12c: capacity is consumed after successful payment confirmation/commit.
DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14LIMIT';
    BEGIN
        INSERT INTO public.coupon_reservations(coupon_id,status)
        VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12c','SUCCEEDED',v_reservation::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12c','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;

-- T12d: an elapsed reservation cannot be redeemed.
DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14RACE';
    -- Model the terminal expired state. The capacity trigger rejects
    -- changing a still-reserved row's expiry into the past; lifecycle code
    -- expires reservations by setting status='expired'.
    INSERT INTO public.coupon_reservations(coupon_id,status,expires_at)
    VALUES (v_coupon,'expired',NOW() - INTERVAL '1 minute')
    RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12-expired-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_reservation UUID;
BEGIN
    SELECT detail::uuid INTO v_reservation FROM wof14_calls WHERE key='wof14-t12-expired-res';
    v_key := 'wof14-t12d-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4900, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14RACE',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_reservation);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12d','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12d','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

-- T12e: a new reservation is allowed after the prior reservation expires.
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14RACE';
    BEGIN
        INSERT INTO public.coupon_reservations(coupon_id,status)
        VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12e','SUCCEEDED',v_reservation::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t12e','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE a record; b record; c record; d record; e record; v_order UUID; v_res UUID; v_order_res UUID; v_res_order UUID;
    v_order_pay TEXT; v_res_state TEXT; v_uses_now INTEGER;
BEGIN
    SELECT * INTO a FROM wof14_calls WHERE key='wof14-t12a';
    IF a.status='RAISED' AND a.detail LIKE '%COUPON_RESERVATION_REQUIRED%' THEN
        RAISE NOTICE 'VERDICT|T12a|PASS|limited-use coupon cannot be used without a reservation';
    ELSE
        RAISE NOTICE 'VERDICT|T12a|FAIL|direct limited-use coupon bypass: status=% detail=%',a.status,a.detail;
    END IF;

    SELECT * INTO b FROM wof14_calls WHERE key='wof14-t12b';
    IF b.status='SUCCEEDED' THEN
        v_order := b.detail::uuid;
        SELECT coupon_reservation_id INTO v_order_res FROM orders WHERE id=v_order;
        SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t12-res' AND status='SUCCEEDED';
        SELECT order_id INTO v_res_order FROM coupon_reservations WHERE id=v_res;
        IF v_order_res=v_res AND v_res_order=v_order THEN
            RAISE NOTICE 'VERDICT|T12b|PASS|valid reservation linked to order in checkout transaction';
        ELSE
            RAISE NOTICE 'VERDICT|T12b|FAIL|reservation linkage mismatch order_ref=% reservation_order=%',v_order_res,v_res_order;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T12b|FAIL|valid reserved coupon checkout failed: %',b.detail;
    END IF;

    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t12c';
    IF c.status='RAISED' AND c.detail LIKE '%COUPON_USAGE_LIMIT_REACHED%' THEN
        -- F-4 hardening: the T12c capacity verdict is only meaningful if the
        -- collection step ACTUALLY committed the use first. Assert the real
        -- state transitions (payment, reservation, counter) — a silently
        -- failed commit_coupon_for_order must fail this verdict too, not
        -- pass because an uncommitted 'reserved' row also consumes capacity.
        SELECT o.payment_status INTO v_order_pay
          FROM public.orders o WHERE o.id = b.detail::uuid;
        SELECT cr.status INTO v_res_state
          FROM public.coupon_reservations cr
         WHERE cr.id = (SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t12-res' AND status='SUCCEEDED');
        SELECT current_uses INTO v_uses_now FROM public.coupons WHERE code='WOF14LIMIT';
        IF v_order_pay='COD_PAID' AND v_res_state='used' AND v_uses_now=1 THEN
            RAISE NOTICE 'VERDICT|T12c|PASS|committed coupon use blocks another reservation';
        ELSE
            RAISE NOTICE 'VERDICT|T12c|FAIL|commit state wrong: payment=% reservation=% uses=%',v_order_pay,v_res_state,v_uses_now;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T12c|FAIL|second reservation was not blocked: status=% detail=%',c.status,c.detail;
    END IF;

    SELECT * INTO d FROM wof14_calls WHERE key='wof14-t12d';
    IF d.status='RAISED' AND d.detail LIKE '%INVALID_COUPON_RESERVATION%' THEN
        RAISE NOTICE 'VERDICT|T12d|PASS|expired reservation cannot be redeemed';
    ELSE
        RAISE NOTICE 'VERDICT|T12d|FAIL|expired reservation was accepted: status=% detail=%',d.status,d.detail;
    END IF;

    SELECT * INTO e FROM wof14_calls WHERE key='wof14-t12e';
    IF e.status='SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T12e|PASS|reservation capacity is released after expiry';
    ELSE
        RAISE NOTICE 'VERDICT|T12e|FAIL|expired reservation continued to consume capacity: %',e.detail;
    END IF;
END $$;
