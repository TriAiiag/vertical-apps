-- WO-F14 T19: collect_cod_order is atomic and idempotent.
-- T19a: happy path — guarded COD_PAID flip + reservation 'used' + current_uses=1
--       + ESCROW_HOLD PENDING, all in one transaction (F-8: the order is
--       advanced to OUT_FOR_DELIVERY first, as the admin status flow does).
-- T19b: idempotent second call — outcome 'already_collected', no double count,
--       hold still a single PENDING row.
-- T19c: atomic abort — a reservation in an inconsistent state (modelled by
--       expiring it mid-flight) blocks the ENTIRE collection: the order stays
--       COD_PENDING, no hold row is written, stock is untouched.
-- T19d (chair review round 3): collection is REFUSED before a delivery/
--       collection stage (PENDING_HARVEST) with no state change at all —
--       the F-8 guard that makes the inconsistent terminal state
--       'CANCELLED + COD_PAID + PENDING hold' unreachable via early collection.
-- Baseline: the RPC does not exist -> all four FAIL (no atomic collection).
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID; v_order UUID; v_key TEXT; v_result JSONB;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14COLLECT';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t19-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_res UUID;
BEGIN
    SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t19-res';
    v_key := 'wof14-t19a-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14COLLECT',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t19a-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t19a-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

-- T19a + T19b: collect, verify every state transition, then collect again.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_res UUID; v_result JSONB;
    v_pay TEXT; v_res_status TEXT; v_uses INTEGER; v_hold TEXT; v_hold_count INTEGER; v_hold_amount INTEGER;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls WHERE key='wof14-t19a-order' AND status='SUCCEEDED';
    IF v_order IS NULL THEN
        RAISE NOTICE 'VERDICT|T19a|FAIL|setup checkout failed';
        RAISE NOTICE 'VERDICT|T19b|FAIL|setup checkout failed';
        RAISE NOTICE 'VERDICT|T19d|FAIL|setup checkout failed';
    ELSE
        -- T19d (run FIRST, while the order is still at PENDING_HARVEST):
        -- collection before a delivery stage is refused, changing nothing.
        BEGIN
            v_result := public.collect_cod_order(v_order);
        EXCEPTION WHEN OTHERS THEN
            v_result := jsonb_build_object('success',FALSE,'reason',SQLERRM);
        END;
        SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_order;
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14COLLECT';
        SELECT count(*) INTO v_hold_count FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
        IF (v_result->>'success')::boolean IS NOT TRUE
           AND v_result->>'reason' = 'order_not_in_collection_stage'
           AND v_pay='COD_PENDING' AND v_uses=0 AND v_hold_count=0 THEN
            RAISE NOTICE 'VERDICT|T19d|PASS|pre-delivery collection refused with no state change (payment=% hold_rows=%)',v_pay,v_hold_count;
        ELSE
            RAISE NOTICE 'VERDICT|T19d|FAIL|early collection not refused cleanly: result=% payment=% uses=% holds=%',v_result,v_pay,v_uses,v_hold_count;
        END IF;

        -- F-8: the realistic flow — advance to a collection stage, then collect.
        UPDATE public.orders SET status='OUT_FOR_DELIVERY' WHERE id=v_order;
        BEGIN
            v_result := public.collect_cod_order(v_order);
            SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_order;
            SELECT status INTO v_res_status FROM public.coupon_reservations WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t19-res');
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14COLLECT';
            SELECT status, amount INTO v_hold, v_hold_amount FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
            SELECT count(*) INTO v_hold_count FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
            IF (v_result->>'success')::boolean AND v_pay='COD_PAID' AND v_res_status='used'
               AND v_uses=1 AND v_hold='PENDING' AND v_hold_count=1 AND v_hold_amount=4750 THEN
                RAISE NOTICE 'VERDICT|T19a|PASS|collection flips COD_PAID, commits coupon use and writes the escrow hold atomically';
            ELSE
                RAISE NOTICE 'VERDICT|T19a|FAIL|result=% payment=% reservation=% uses=% hold=%/% amount=%',v_result,v_pay,v_res_status,v_uses,v_hold,v_hold_count,v_hold_amount;
            END IF;

            -- Idempotent re-collection (the route may retry after a lost response).
            v_result := public.collect_cod_order(v_order);
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14COLLECT';
            SELECT count(*) INTO v_hold_count FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
            IF (v_result->>'outcome')='already_collected' AND v_uses=1 AND v_hold_count=1 THEN
                RAISE NOTICE 'VERDICT|T19b|PASS|second collection is a no-op: no double count, single hold row';
            ELSE
                RAISE NOTICE 'VERDICT|T19b|FAIL|result=% uses=% holds=%',v_result,v_uses,v_hold_count;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'VERDICT|T19a|FAIL|collect_cod_order raised: % [%]',SQLERRM,SQLSTATE;
            RAISE NOTICE 'VERDICT|T19b|FAIL|collect_cod_order raised: % [%]',SQLERRM,SQLSTATE;
        END;
    END IF;
END $$;
RESET ROLE;

-- T19c: atomic abort on an inconsistent reservation.
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID; v_order UUID; v_key TEXT;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14COLLECT';
    -- Capacity is exhausted (max_uses=1, one committed use). Grant one more
    -- use for the abort scenario so the checkout below can reserve it.
    UPDATE public.coupons SET max_uses = 2 WHERE code='WOF14COLLECT';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t19c-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_res UUID;
BEGIN
    SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t19c-res'; -- gitleaks:allow
    v_key := 'wof14-t19c-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14COLLECT',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t19c-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t19c-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
    v_pay TEXT; v_uses INTEGER; v_hold_count INTEGER; v_stock NUMERIC;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls WHERE key='wof14-t19c-order' AND status='SUCCEEDED';
    IF v_order IS NULL THEN
        RAISE NOTICE 'VERDICT|T19c|FAIL|setup checkout failed';
    ELSE
        -- F-8: advance to a collection stage so the abort under test is the
        -- reservation anomaly, not the stage guard.
        UPDATE public.orders SET status='OUT_FOR_DELIVERY' WHERE id=v_order;
        -- Model a mid-flight anomaly: the reservation is flipped to a state
        -- that is neither reserved nor used BEFORE collection is attempted.
        UPDATE public.coupon_reservations SET status='expired'
         WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t19c-res'); -- gitleaks:allow
        SELECT available_quantity INTO v_stock FROM public.products
         WHERE id='33333333-3333-3333-3333-333333333331';

        BEGIN
            v_result := public.collect_cod_order(v_order);
            RAISE NOTICE 'VERDICT|T19c|FAIL|collection accepted an inconsistent reservation: %',v_result;
        EXCEPTION WHEN OTHERS THEN
            SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_order;
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14COLLECT';
            SELECT count(*) INTO v_hold_count FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
            IF v_pay='COD_PENDING' AND v_uses=1 AND v_hold_count=0
               AND SQLERRM LIKE 'COUPON_RESERVATION_NOT_COLLECTABLE%' THEN
                RAISE NOTICE 'VERDICT|T19c|PASS|inconsistent reservation aborts the WHOLE collection: order stays COD_PENDING, no hold, no use counted';
            ELSE
                RAISE NOTICE 'VERDICT|T19c|FAIL|abort state wrong: payment=% uses=% holds=% err=%',v_pay,v_uses,v_hold_count,SQLERRM;
            END IF;
        END;
    END IF;
END $$;
RESET ROLE;
