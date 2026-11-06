-- WO-F14 T14: coupon capacity is released correctly on cancellation.
-- T14a: cancel a COD_PENDING order -> reservation expired, no current_uses decrement.
-- T14b: collect COD at a delivery stage (F-8) -> committed state asserted
--       (COD_PAID + used + uses=1 + PENDING hold) -> ordinary cancellation
--       is REFUSED (a delivered/collected order is not customer-cancellable)
--       and NOTHING changes: payment, hold, reservation, counter all intact.
-- T14c (chair review round 3): a COD_PAID order that is still cancellable
--       (legacy pre-F-8 data or an ops anomaly) refuses cancellation without
--       the explicit refund flag, and with p_refund_collected_cash=TRUE the
--       SAME transaction cancels + enters the refund lane: payment
--       COD_PAID -> REFUND_INITIATED, ESCROW_HOLD PENDING -> REVERSED,
--       committed coupon use reversed, stock restored, capacity freed.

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
    v_order_status TEXT; v_stock NUMERIC; v_stock_before NUMERIC;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t14b-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        -- F-8: the realistic collection flow — the order advances to a
        -- delivery/collection stage first (the admin status route's job),
        -- then cash is collected through the ATOMIC collection RPC.
        UPDATE public.orders SET status='OUT_FOR_DELIVERY' WHERE id=v_order;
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

        -- A collected order sits at a delivery stage: the ordinary cancel
        -- gate must refuse it (money and goods already changed hands). The
        -- refusal must leave EVERY money artefact untouched.
        SELECT available_quantity INTO v_stock_before FROM public.products
         WHERE id='33333333-3333-3333-3333-333333333331';
        BEGIN
            v_result := public.cancel_order_and_restore_stock(v_order);
        EXCEPTION WHEN OTHERS THEN
            v_result := jsonb_build_object('success',FALSE,'reason',SQLERRM);
        END;
        SELECT payment_status, status INTO v_pay, v_order_status FROM public.orders WHERE id=v_order;
        SELECT status INTO v_res_status FROM public.coupon_reservations
         WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t14b-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CANCELB';
        SELECT status INTO v_hold FROM public.escrow_ledger
         WHERE order_id=v_order AND type='ESCROW_HOLD';
        SELECT available_quantity INTO v_stock FROM public.products
         WHERE id='33333333-3333-3333-3333-333333333331';
        IF (v_result->>'success')::boolean IS NOT TRUE
           AND v_result->>'reason' = 'order_not_cancellable'
           AND v_pay='COD_PAID' AND v_order_status='OUT_FOR_DELIVERY'
           AND v_res_status='used' AND v_uses=1 AND v_hold='PENDING'
           AND v_stock = v_stock_before THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-cancel','SUCCEEDED',v_result::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        ELSE
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-cancel','RAISED',
                format('refused-cancel state: result=%s payment=%s order=%s reservation=%s uses=%s hold=%s stock=%s',v_result,v_pay,v_order_status,v_res_status,v_uses,v_hold,v_stock))
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END IF;
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14b-cancel','SKIPPED','checkout did not create order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;
RESET ROLE;

-- T14c: legacy/anomaly COD_PAID order still in a cancellable stage.
-- Modelled with direct fixture writes (pre-F-8 early collection or an ops
-- anomaly); the cancel RPC must own the money state on BOTH legs.
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID; v_order UUID; v_key TEXT;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14CANCELB';
    -- WOF14CANCELB capacity (max_uses=1) is still consumed by the T14b use;
    -- bump it for the T14c scenario.
    UPDATE public.coupons SET max_uses=2 WHERE code='WOF14CANCELB';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14c-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_res UUID;
BEGIN
    SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t14c-res';
    v_key := 'wof14-t14c-order-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14CANCELB',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_res);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14c-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14c-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB; v_stock_before NUMERIC;
    v_pay TEXT; v_order_status TEXT; v_res_status TEXT; v_uses INTEGER; v_hold TEXT; v_stock NUMERIC;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t14c-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        -- Model the legacy collected-but-cancellable state directly: the
        -- collection happened while the order was still PENDING_HARVEST
        -- (exactly what the F-8 stage guard now prevents).
        UPDATE public.orders SET payment_status='COD_PAID' WHERE id=v_order;
        INSERT INTO public.escrow_ledger (order_id, type, amount, status, metadata)
        VALUES (v_order, 'ESCROW_HOLD', 4750, 'PENDING',
                jsonb_build_object('rail','COD','written_by','t14c-fixture'));
        UPDATE public.coupon_reservations SET status='used'
         WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t14c-res');
        UPDATE public.coupons SET current_uses = current_uses + 1 WHERE code='WOF14CANCELB';
        SELECT available_quantity INTO v_stock_before FROM public.products
         WHERE id='33333333-3333-3333-3333-333333333331';

        -- Leg 1: without the refund flag the cancel REFUSES and changes
        -- nothing (no CANCELLED + COD_PAID + PENDING-hold limbo).
        BEGIN
            v_result := public.cancel_order_and_restore_stock(v_order);
        EXCEPTION WHEN OTHERS THEN
            v_result := jsonb_build_object('success',FALSE,'reason',SQLERRM);
        END;
        SELECT payment_status, status INTO v_pay, v_order_status FROM public.orders WHERE id=v_order;
        SELECT status INTO v_hold FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
        IF (v_result->>'success')::boolean IS NOT TRUE
           AND v_result->>'reason' = 'cod_cash_already_collected'
           AND v_pay='COD_PAID' AND v_order_status='PENDING_HARVEST' AND v_hold='PENDING' THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14c-refuse','SUCCEEDED',v_result::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        ELSE
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14c-refuse','RAISED',
                format('unflagged cancel state: result=%s payment=%s order=%s hold=%s',v_result,v_pay,v_order_status,v_hold))
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END IF;

        -- Leg 2: with the refund flag ONE transaction cancels the order,
        -- enters the refund lane and reverses every money artefact.
        BEGIN
            v_result := public.cancel_order_and_restore_stock(v_order, TRUE);
        EXCEPTION WHEN OTHERS THEN
            v_result := jsonb_build_object('success',FALSE,'reason',SQLERRM);
        END;
        SELECT payment_status, status INTO v_pay, v_order_status FROM public.orders WHERE id=v_order;
        SELECT status INTO v_res_status FROM public.coupon_reservations
         WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t14c-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CANCELB';
        SELECT status INTO v_hold FROM public.escrow_ledger
         WHERE order_id=v_order AND type='ESCROW_HOLD';
        SELECT available_quantity INTO v_stock FROM public.products
         WHERE id='33333333-3333-3333-3333-333333333331';
        IF (v_result->>'success')::boolean AND (v_result->>'refund_initiated')::boolean
           AND v_order_status='CANCELLED' AND v_pay='REFUND_INITIATED'
           AND v_hold='REVERSED' AND v_res_status='expired' AND v_uses=1
           AND v_stock = v_stock_before + 1 THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14c-refund','SUCCEEDED',v_result::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        ELSE
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14c-refund','RAISED',
                format('refund-cancel state: result=%s payment=%s order=%s reservation=%s uses=%s hold=%s stock=%s',v_result,v_pay,v_order_status,v_res_status,v_uses,v_hold,v_stock))
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END IF;
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t14c-refund','SKIPPED','checkout did not create order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;
RESET ROLE;

DO $$
DECLARE
    ar record; ac record; au record; br record; bc record; bcommit record;
    cr record; cf record; crefund record;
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

    -- T14b: the realistic collected flow — committed state asserted, then
    -- the ordinary cancel refused with EVERY money artefact intact.
    SELECT * INTO br FROM wof14_calls WHERE key='wof14-t14b-order';
    SELECT * INTO bc FROM wof14_calls WHERE key='wof14-t14b-cancel'; -- gitleaks:allow
    SELECT * INTO bcommit FROM wof14_calls WHERE key='wof14-t14b-commit';
    IF br.status='SUCCEEDED' AND bc.status='SUCCEEDED' AND bcommit.status='SUCCEEDED' THEN
        SELECT status INTO v_status FROM public.coupon_reservations
        WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t14b-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CANCELB';
        SELECT status INTO v_order_status FROM public.orders WHERE id=br.detail::uuid;
        IF v_status='used' AND v_uses=1 AND v_order_status='OUT_FOR_DELIVERY' THEN
            RAISE NOTICE 'VERDICT|T14b|PASS|collected COD order refuses ordinary cancellation with payment/escrow/coupon state intact';
        ELSE
            RAISE NOTICE 'VERDICT|T14b|FAIL|reservation=% current_uses=% order_status=%',v_status,v_uses,v_order_status;
        END IF;
    ELSIF br.status='SUCCEEDED' AND bcommit.status IS DISTINCT FROM 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T14b|FAIL|atomic collection did not reach the committed state: %',bcommit.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T14b|FAIL|checkout/cancel statuses=%/%',br.status,bc.status;
    END IF;

    -- T14c: unflagged cancel refused; refund-flagged cancel reverses the
    -- whole collected state atomically (payment, escrow, coupon, stock).
    SELECT * INTO cr FROM wof14_calls WHERE key='wof14-t14c-order';
    SELECT * INTO cf FROM wof14_calls WHERE key='wof14-t14c-refuse';
    SELECT * INTO crefund FROM wof14_calls WHERE key='wof14-t14c-refund'; -- gitleaks:allow
    IF cr.status='SUCCEEDED' AND cf.status='SUCCEEDED' AND crefund.status='SUCCEEDED' THEN
        SELECT status INTO v_status FROM public.coupon_reservations
        WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t14c-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14CANCELB';
        SELECT status INTO v_order_status FROM public.orders WHERE id=cr.detail::uuid;
        IF v_status='expired' AND v_uses=1 AND v_order_status='CANCELLED' THEN
            RAISE NOTICE 'VERDICT|T14c|PASS|refund-flagged cancel moves collected cash to REFUND_INITIATED, reverses the hold and the committed coupon use';
        ELSE
            RAISE NOTICE 'VERDICT|T14c|FAIL|reservation=% current_uses=% order_status=%',v_status,v_uses,v_order_status;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T14c|FAIL|checkout/refuse/refund statuses=%/%/% (refuse=% refund=%)',cr.status,cf.status,crefund.status,cf.detail,crefund.detail;
    END IF;
END $$;
