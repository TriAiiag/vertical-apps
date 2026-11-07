-- WO-F14 T16b: undoing COD collection against an ALREADY-RELEASED escrow hold
-- must fail closed BEFORE mutating anything (GPT r256 residual 1).
--
-- The release lane (release_escrow_for_order, WO-D) pays the farmer out of a
-- collected COD order once it is COMPLETED and the 48h dispute window has
-- closed, flipping the capture-time ESCROW_HOLD to RELEASED. If an admin then
-- tries to undo the collection, the pre-r257 RPC silently "succeeded": it
-- flipped the order to COD_PENDING and reopened the coupon, its
-- status='PENDING' escrow UPDATE matched zero rows, and it still returned
-- success=true — persisting a COD_PENDING order against a RELEASED hold that
-- re-collection then refuses (COD_ESCROW_CONFLICT). T16 only covers the
-- PENDING -> REVERSED path; this test pins the fail-closed contract:
-- undo against a RELEASED hold returns farmer_already_paid and leaves the
-- payment, coupon and escrow artefacts EXACTLY as they were.

-- One-use reservation for the dedicated fixture coupon WOF14UNDOREL.
SET ROLE service_role;
DO $$
DECLARE v_coupon UUID; v_reservation UUID;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14UNDOREL';
    INSERT INTO public.coupon_reservations(coupon_id,status)
    VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-res','SUCCEEDED',v_reservation::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;

-- Authenticated COD checkout that consumes the reservation.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT; v_reservation UUID;
BEGIN
    SELECT detail::uuid INTO v_reservation FROM wof14_calls WHERE key='wof14-t16b-res';
    v_key := 'wof14-t16b-order-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 4750, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key, p_discount_code := 'WOF14UNDOREL',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":1,"price_locked":5000,"name":"Tomatoes"}]',
            p_coupon_reservation_id := v_reservation);
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-order','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-order','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

-- Atomic collection: COD_PAID + committed coupon + PENDING hold.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
    v_pay TEXT; v_res_status TEXT; v_uses INTEGER; v_hold TEXT;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t16b-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        UPDATE public.orders SET status='OUT_FOR_DELIVERY' WHERE id=v_order;
        BEGIN
            v_result := public.collect_cod_order(v_order);
        EXCEPTION WHEN OTHERS THEN
            v_result := jsonb_build_object('success',FALSE,'reason',SQLERRM);
        END;
        SELECT payment_status INTO v_pay FROM public.orders WHERE id=v_order;
        SELECT status INTO v_res_status FROM public.coupon_reservations
         WHERE id=(SELECT detail::uuid FROM wof14_calls WHERE key='wof14-t16b-res');
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14UNDOREL';
        SELECT status INTO v_hold FROM public.escrow_ledger
         WHERE order_id=v_order AND type='ESCROW_HOLD';
        IF (v_result->>'success')::boolean AND v_pay='COD_PAID' AND v_res_status='used'
           AND v_uses=1 AND v_hold='PENDING' THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-commit','SUCCEEDED',v_result::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        ELSE
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-commit','RAISED',
                format('collect state: result=%s payment=%s reservation=%s uses=%s hold=%s',v_result,v_pay,v_res_status,v_uses,v_hold))
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END IF;
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-commit','SKIPPED','checkout did not create order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;
RESET ROLE;

-- Simulate the release lane having paid the farmer out of this order: the
-- capture-time hold flips to RELEASED (release_escrow_for_order requires
-- COMPLETED + a closed dispute window, which is orthogonal to the undo
-- contract under test, so the terminal state is staged directly).
SET ROLE service_role;
DO $$
DECLARE v_order UUID;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t16b-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        UPDATE public.escrow_ledger
           SET status='RELEASED', processed_at=NOW(), updated_at=NOW()
         WHERE order_id=v_order AND type='ESCROW_HOLD' AND status='PENDING';
    END IF;
END $$;
RESET ROLE;

-- The undo attempt against the released hold.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_result JSONB;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls
    WHERE key='wof14-t16b-order' AND status='SUCCEEDED';
    IF v_order IS NOT NULL THEN
        BEGIN
            v_result := public.undo_cod_collected_order(v_order);
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-undo','SUCCEEDED',v_result::text)
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        EXCEPTION WHEN OTHERS THEN
            INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-undo','RAISED',SQLERRM||' ['||SQLSTATE||']')
            ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
        END;
    ELSE
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t16b-undo','SKIPPED','checkout did not create order')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END IF;
END $$;
RESET ROLE;

-- Verdict: refusal with farmer_already_paid AND every artefact unchanged.
SET ROLE service_role;
DO $$
DECLARE v_order UUID; v_res UUID; v_result JSONB;
    v_status TEXT; v_payment TEXT; v_uses INTEGER; v_hold TEXT; v_commit record; v_undo record;
BEGIN
    SELECT detail::uuid INTO v_order FROM wof14_calls WHERE key='wof14-t16b-order' AND status='SUCCEEDED';
    SELECT detail::uuid INTO v_res FROM wof14_calls WHERE key='wof14-t16b-res';
    SELECT * INTO v_commit FROM wof14_calls WHERE key='wof14-t16b-commit';
    SELECT * INTO v_undo FROM wof14_calls WHERE key='wof14-t16b-undo';
    IF v_order IS NULL OR v_commit.status IS DISTINCT FROM 'SUCCEEDED'
       OR v_undo.status IS DISTINCT FROM 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T16b|FAIL|setup failed: commit=% undo=%',v_commit.status,v_undo.status;
    ELSE
        v_result := v_undo.detail::jsonb;
        SELECT status INTO v_status FROM public.coupon_reservations WHERE id=v_res;
        SELECT payment_status INTO v_payment FROM public.orders WHERE id=v_order;
        SELECT current_uses INTO v_uses FROM public.coupons WHERE code='WOF14UNDOREL';
        SELECT status INTO v_hold FROM public.escrow_ledger WHERE order_id=v_order AND type='ESCROW_HOLD';
        IF (v_result->>'success')::boolean IS FALSE
           AND v_result->>'reason' = 'farmer_already_paid'
           AND v_payment='COD_PAID' AND v_status='used' AND v_uses=1 AND v_hold='RELEASED' THEN
            RAISE NOTICE 'VERDICT|T16b|PASS|undo against a RELEASED escrow hold fails closed (farmer_already_paid) with payment, coupon and escrow artefacts untouched';
        ELSE
            RAISE NOTICE 'VERDICT|T16b|FAIL|wrong refusal state: result=% payment=% reservation=% current_uses=% hold=%',v_result,v_payment,v_status,v_uses,v_hold;
        END IF;
    END IF;
END $$;
RESET ROLE;
