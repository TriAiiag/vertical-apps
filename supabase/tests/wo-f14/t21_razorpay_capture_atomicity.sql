-- WO-F14 T21 (chair review round 3): capture_razorpay_payment is the atomic
-- Razorpay money-write. The payment-verify / webhook pair previously flipped
-- PENDING -> PAID in one write and committed the coupon in a second,
-- fail-open call; the already-PAID replay paths never retried the coupon leg.
-- T21a: guarded capture — PAID + payment id + coupon commit (uses=1) in ONE
--       transaction; the RPC itself writes NO escrow row (the webhook's
--       ensureEscrowHold owns that, idempotently).
-- T21b: idempotent replay — outcome 'already_paid', coupon 'already_committed',
--       no double count.
-- T21c: durable reconciliation — an already-PAID order whose reservation is
--       still 'reserved' (the exact state the fail-open split could leave
--       behind) is REPAIRED by the same RPC: coupon committed exactly once.
-- T21d: underpayment is refused with NO state change (order stays PENDING,
--       reservation reserved, counter untouched).
-- T21e: a reservation in an invalid state aborts the WHOLE capture — the
--       order stays PENDING (the PAID flip rolls back with the coupon leg).
-- T21f: domain refusals — a COD order is 'not_a_razorpay_order' and a
--       CANCELLED razorpay order is 'order_cancelled', both without writes.
-- Baseline: the RPC does not exist -> all six FAIL.

SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_res_a UUID; v_res_c UUID; v_res_d UUID; v_res_e UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14CAPTURE';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_res_a;
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_res_c;
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_res_d;
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_res_e;
    INSERT INTO wof14_calls(key,status,detail) VALUES
        ('wof14-t21a-res','SUCCEEDED',v_res_a::text),
        ('wof14-t21c-res','SUCCEEDED',v_res_c::text),
        ('wof14-t21d-res','SUCCEEDED',v_res_d::text),
        ('wof14-t21e-res','SUCCEEDED',v_res_e::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

-- Four RAZORPAY checkouts (a, c, d, e) + one COD order (f, second leg).
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_res UUID; v_gw TEXT; v_n TEXT;
BEGIN
    -- FULL per-run nonce (an 8-char day-stable prefix would collide
    -- across same-day reruns and hit the idempotency-replay path).
    v_n := (SELECT nonce FROM wof14_run);
    v_res := (SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t21a-res'); -- gitleaks:allow
    v_key := 'wof14-t21a-' || v_n; v_gw := 'order_WOF14T21A' || v_n;
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_razorpay_order_id := v_gw,
            p_payment_method := 'RAZORPAY', p_payment_status := 'PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14CAPTURE',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t21a-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t21a-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_res := (SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t21c-res'); -- gitleaks:allow
    v_key := 'wof14-t21c-' || v_n; v_gw := 'order_WOF14T21C' || v_n;
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_razorpay_order_id := v_gw,
            p_payment_method := 'RAZORPAY', p_payment_status := 'PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14CAPTURE',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t21c-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t21c-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_res := (SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t21d-res'); -- gitleaks:allow
    v_key := 'wof14-t21d-' || v_n; v_gw := 'order_WOF14T21D' || v_n;
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_razorpay_order_id := v_gw,
            p_payment_method := 'RAZORPAY', p_payment_status := 'PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14CAPTURE',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t21d-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t21d-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_res := (SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t21e-res');
    v_key := 'wof14-t21e-' || v_n; v_gw := 'order_WOF14T21E' || v_n;
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_razorpay_order_id := v_gw,
            p_payment_method := 'RAZORPAY', p_payment_status := 'PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14CAPTURE',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t21e-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t21e-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

-- T21a + T21b: atomic capture, then idempotent replay.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
    v_pay TEXT; v_pay_id TEXT; v_res_status TEXT; v_uses INTEGER; v_holds INTEGER;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls WHERE key='wof14-t21a-order' AND status='SUCCEEDED';
    IF v_order IS NULL THEN
        RAISE NOTICE 'VERDICT|T21a|FAIL|setup checkout failed';
        RAISE NOTICE 'VERDICT|T21b|FAIL|setup checkout failed';
    ELSE
        BEGIN
            v_result := public.capture_razorpay_payment(v_order, 'pay_WOF14T21A', 4750);
            SELECT payment_status, razorpay_payment_id INTO v_pay, v_pay_id FROM public.orders WHERE id=v_order;
            SELECT status INTO v_res_status FROM public.coupon_reservations
             WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t21a-res'); -- gitleaks:allow
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CAPTURE';
            SELECT count(*) INTO v_holds FROM public.escrow_ledger WHERE order_id=v_order;
            IF (v_result->>'success')::boolean AND (v_result->>'outcome')='captured'
               AND (v_result->>'coupon')='committed'
               AND v_pay='PAID' AND v_pay_id='pay_WOF14T21A'
               AND v_res_status='used' AND v_uses=1 AND v_holds=0 THEN
                RAISE NOTICE 'VERDICT|T21a|PASS|capture flips PAID, records the payment id and commits the coupon use atomically (no escrow row from the RPC)';
            ELSE
                RAISE NOTICE 'VERDICT|T21a|FAIL|result=% payment=% pay_id=% reservation=% uses=% escrow_rows=%',v_result,v_pay,v_pay_id,v_res_status,v_uses,v_holds;
            END IF;

            v_result := public.capture_razorpay_payment(v_order, 'pay_WOF14T21A', 4750);
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CAPTURE';
            IF (v_result->>'success')::boolean AND (v_result->>'outcome')='already_paid'
               AND (v_result->>'coupon')='already_committed' AND v_uses=1 THEN
                RAISE NOTICE 'VERDICT|T21b|PASS|replay is idempotent: already_paid + already_committed, no double count';
            ELSE
                RAISE NOTICE 'VERDICT|T21b|FAIL|result=% uses=%',v_result,v_uses;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'VERDICT|T21a|FAIL|capture_razorpay_payment raised: % [%]',SQLERRM,SQLSTATE;
            RAISE NOTICE 'VERDICT|T21b|FAIL|capture_razorpay_payment raised: % [%]',SQLERRM,SQLSTATE;
        END;
    END IF;
END $$;
RESET ROLE;

-- T21c: durable reconciliation of the fail-open legacy state.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
    v_pay TEXT; v_res_status TEXT; v_uses INTEGER;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls WHERE key='wof14-t21c-order' AND status='SUCCEEDED';
    IF v_order IS NULL THEN
        RAISE NOTICE 'VERDICT|T21c|FAIL|setup checkout failed';
    ELSE
        -- Model the exact state the old fail-open split could leave behind:
        -- the order was already flipped PAID, but the coupon leg never ran.
        UPDATE public.orders
           SET payment_status='PAID', razorpay_payment_id='pay_WOF14T21C'
         WHERE id=v_order AND payment_status='PENDING';

        BEGIN
            v_result := public.capture_razorpay_payment(v_order, 'pay_WOF14T21C', 4750);
            SELECT status INTO v_res_status FROM public.coupon_reservations
             WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t21c-res'); -- gitleaks:allow
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CAPTURE';
            IF (v_result->>'success')::boolean AND (v_result->>'outcome')='already_paid'
               AND (v_result->>'coupon')='committed'
               AND v_res_status='used' AND v_uses=2 THEN
                RAISE NOTICE 'VERDICT|T21c|PASS|already-paid order with stranded reserved reservation is reconciled: coupon committed exactly once';
            ELSE
                RAISE NOTICE 'VERDICT|T21c|FAIL|result=% reservation=% uses=%',v_result,v_res_status,v_uses;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'VERDICT|T21c|FAIL|reconciliation raised: % [%]',SQLERRM,SQLSTATE;
        END;
    END IF;
END $$;
RESET ROLE;

-- T21d: underpayment refuses with no state change.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
    v_pay TEXT; v_res_status TEXT; v_uses INTEGER;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls WHERE key='wof14-t21d-order' AND status='SUCCEEDED';
    IF v_order IS NULL THEN
        RAISE NOTICE 'VERDICT|T21d|FAIL|setup checkout failed';
    ELSE
        BEGIN
            v_result := public.capture_razorpay_payment(v_order, 'pay_WOF14T21D', 100);
            SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_order;
            SELECT status INTO v_res_status FROM public.coupon_reservations
             WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t21d-res'); -- gitleaks:allow
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CAPTURE';
            IF (v_result->>'success')::boolean IS NOT TRUE
               AND (v_result->>'reason')='underpayment'
               AND v_pay='PENDING' AND v_res_status='reserved' AND v_uses=2 THEN
                RAISE NOTICE 'VERDICT|T21d|PASS|underpayment never marks PAID and changes nothing';
            ELSE
                RAISE NOTICE 'VERDICT|T21d|FAIL|result=% payment=% reservation=% uses=%',v_result,v_pay,v_res_status,v_uses;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'VERDICT|T21d|FAIL|underpayment capture raised: % [%]',SQLERRM,SQLSTATE;
        END;
    END IF;
END $$;
RESET ROLE;

-- T21e: an invalid reservation state aborts the WHOLE capture.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
    v_pay TEXT; v_res_status TEXT; v_uses INTEGER; v_holds INTEGER;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls WHERE key='wof14-t21e-order' AND status='SUCCEEDED';
    IF v_order IS NULL THEN
        RAISE NOTICE 'VERDICT|T21e|FAIL|setup checkout failed';
    ELSE
        UPDATE public.coupon_reservations SET status='expired'
         WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t21e-res');
        BEGIN
            v_result := public.capture_razorpay_payment(v_order, 'pay_WOF14T21E', 4750);
            RAISE NOTICE 'VERDICT|T21e|FAIL|capture accepted an invalid reservation: %',v_result;
        EXCEPTION WHEN OTHERS THEN
            SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_order;
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CAPTURE';
            SELECT count(*) INTO v_holds FROM public.escrow_ledger WHERE order_id=v_order;
            IF v_pay='PENDING' AND v_uses=2 AND v_holds=0
               AND SQLERRM LIKE 'COUPON_RESERVATION_NOT_COMMITTABLE%' THEN
                RAISE NOTICE 'VERDICT|T21e|PASS|invalid reservation aborts the WHOLE capture: order stays PENDING, use uncounted';
            ELSE
                RAISE NOTICE 'VERDICT|T21e|FAIL|abort state wrong: payment=% uses=% holds=% err=%',v_pay,v_uses,v_holds,SQLERRM;
            END IF;
        END;
    END IF;
END $$;
RESET ROLE;

-- T21f: domain refusals — COD order and CANCELLED razorpay order.
SET ROLE service_role;
DO $$
DECLARE v_cod_order UUID; v_rzp_order UUID; v_result JSONB;
    v_pay TEXT; v_n TEXT; v_key TEXT;
BEGIN
    -- A fresh COD checkout to refuse on rail grounds.
    -- FULL per-run nonce (an 8-char day-stable prefix would collide
    -- across same-day reruns and hit the idempotency-replay path).
    v_n := (SELECT nonce FROM wof14_run);
    v_key := 'wof14-t21f-' || v_n;
    v_cod_order := public.process_guest_checkout(
        p_customer_name := 'T21 Rail Guard', p_customer_phone := '+919000000887',
        p_customer_address := 'Village 21', p_total_amount := 5000, p_farmer_tip := 0,
        p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
        p_idempotency_key := v_key,
        p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]');
    BEGIN
        v_result := public.capture_razorpay_payment(v_cod_order, 'pay_WOF14T21F', 5000);
        SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_cod_order;
        IF (v_result->>'success')::boolean IS NOT TRUE
           AND (v_result->>'reason')='not_a_razorpay_order' AND v_pay='COD_PENDING' THEN
            RAISE NOTICE 'VERDICT|T21f1|PASS|COD order refused: not_a_razorpay_order, state untouched';
        ELSE
            RAISE NOTICE 'VERDICT|T21f1|FAIL|result=% payment=%',v_result,v_pay;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'VERDICT|T21f1|FAIL|raised: % [%]',SQLERRM,SQLSTATE;
    END;

    -- The captured T21a order, cancelled, must not be resurrected.
    SELECT detail::uuid INTO v_rzp_order FROM wof14_calls WHERE key='wof14-t21a-order' AND status='SUCCEEDED';
    UPDATE public.orders SET status='CANCELLED' WHERE id=v_rzp_order;
    BEGIN
        v_result := public.capture_razorpay_payment(v_rzp_order, 'pay_WOF14T21A2', 4750);
        IF (v_result->>'success')::boolean IS NOT TRUE
           AND (v_result->>'reason')='order_cancelled' THEN
            RAISE NOTICE 'VERDICT|T21f2|PASS|cancelled razorpay order refused: captured money on a dead order stays ops-owned';
        ELSE
            RAISE NOTICE 'VERDICT|T21f2|FAIL|result=%',v_result;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'VERDICT|T21f2|FAIL|raised: % [%]',SQLERRM,SQLSTATE;
    END;
END $$;
RESET ROLE;
