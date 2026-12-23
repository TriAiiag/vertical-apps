-- WO-F14 T16: undoing COD collection reopens, rather than consumes, its coupon reservation.
-- F-4 hardening: the collection step goes through the ATOMIC collect_cod_order RPC
-- (the real admin-route path since F-2) and the COMMITTED intermediate state is
-- asserted BEFORE the undo runs — a silently failed collection must fail this test.
-- The re-collection after undo must also REOPEN the reversed escrow hold
-- (uq_escrow_hold_per_order permits one hold row per order — the old route's
-- plain INSERT hit a unique violation and reported success anyway).

-- Create the one-use coupon reservation through the trusted service role.
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14UNDO';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

-- Authenticated checkout with the finite-use reservation.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_reservation UUID;
BEGIN
    SELECT detail::uuid INTO v_reservation FROM wof14_calls WHERE key='wof14-t16-res';
    v_key := 'wof14-t16-order-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14UNDO',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_reservation);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

-- Atomic cash collection: COD_PAID + coupon commit + escrow hold, one tx.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
    v_pay TEXT; v_res_status TEXT; v_uses INTEGER; v_hold TEXT;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t16-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        -- F-8: cash is collected at a delivery/collection stage.
        UPDATE public.orders SET status='OUT_FOR_DELIVERY' WHERE id=v_order;
        BEGIN
            v_result := public.collect_cod_order(v_order);
        EXCEPTION WHEN OTHERS THEN
            v_result := jsonb_build_object('success',FALSE,'reason',SQLERRM);
        END;
        SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_order;
        SELECT status INTO v_res_status FROM public.coupon_reservations
         WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t16-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14UNDO';
        SELECT status INTO v_hold FROM public.escrow_ledger
         WHERE order_id=v_order AND type='ESCROW_HOLD';
        IF (v_result->>'success')::boolean AND v_pay='COD_PAID' AND v_res_status='used'
           AND v_uses=1 AND v_hold='PENDING' THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-commit','SUCCEEDED',v_result::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        ELSE
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-commit','RAISED',
                format('collect state: result=%s payment=%s reservation=%s uses=%s hold=%s',v_result,v_pay,v_res_status,v_uses,v_hold))
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END IF;
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-commit','SKIPPED','checkout did not create order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;

-- Undo must atomically set COD_PENDING, used -> reserved, decrement current_uses,
-- and reverse the escrow hold.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t16-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        BEGIN
            v_result := public.undo_cod_collected_order(v_order);
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-undo','SUCCEEDED',v_result::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        EXCEPTION WHEN OTHERS THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-undo','RAISED',SQLERRM||' ['||SQLSTATE||']')
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END;
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16-undo','SKIPPED','checkout did not create order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;
RESET ROLE;

SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_res UUID; v_result JSONB;
    v_status TEXT; v_payment TEXT; v_uses INTEGER; v_hold TEXT; v_commit record; v_undo record;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls WHERE key='wof14-t16-order' AND status='SUCCEEDED';
    SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t16-res';
    SELECT * INTO v_commit FROM wof14_calls WHERE key='wof14-t16-commit';
    SELECT * INTO v_undo FROM wof14_calls WHERE key='wof14-t16-undo';
    IF v_order IS NULL OR v_commit.status IS DISTINCT FROM 'SUCCEEDED'
       OR v_undo.status IS DISTINCT FROM 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T16|FAIL|checkout/collection/undo failed: commit=% undo=%',v_commit.status,v_undo.status;
    ELSE
        SELECT status INTO v_status FROM public.coupon_reservations WHERE id=v_res;
        SELECT payment_status INTO v_payment FROM public.orders WHERE id=v_order;
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14UNDO';
        SELECT status INTO v_hold FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
        IF v_status='reserved' AND v_payment='COD_PENDING' AND v_uses=0 AND v_hold='REVERSED' THEN
            -- Re-collect through the atomic RPC: the reversed hold must REOPEN
            -- (PENDING) and the reservation must commit exactly once again.
            BEGIN
                v_result := public.collect_cod_order(v_order);
            EXCEPTION WHEN OTHERS THEN
                v_result := jsonb_build_object('success',FALSE,'reason',SQLERRM);
            END;
            SELECT status INTO v_status FROM public.coupon_reservations WHERE id=v_res;
            SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14UNDO';
            SELECT status INTO v_hold FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
            IF (v_result->>'success')::boolean AND v_status='used' AND v_uses=1 AND v_hold='PENDING' THEN
                RAISE NOTICE 'VERDICT|T16|PASS|COD undo atomically reopens coupon reservation and escrow; atomic re-collection recommits exactly once and reopens the hold';
            ELSE
                RAISE NOTICE 'VERDICT|T16|FAIL|re-collection wrong: result=% reservation=% current_uses=% hold=%',v_result,v_status,v_uses,v_hold;
            END IF;
        ELSE
            RAISE NOTICE 'VERDICT|T16|FAIL|undo result reservation=% payment=% current_uses=% hold=%',v_status,v_payment,v_uses,v_hold;
        END IF;
    END IF;
END $$;
RESET ROLE;
