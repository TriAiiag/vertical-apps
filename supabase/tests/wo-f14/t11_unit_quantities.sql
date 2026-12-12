-- WO-F14 T11: SQL quantity rules match PriceResolver by product unit.
-- T11a: 0.25 of a bunch is rejected.
-- T11b: one whole bunch remains valid.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order UUID; v_key TEXT;
BEGIN
    v_key := 'wof14-t11a-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 250, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333334","quantity":0.25,"price_locked":1000,"name":"Spinach Bunch"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t11a','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t11a','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;

    v_key := 'wof14-t11b-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 1000, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333334","quantity":1,"price_locked":1000,"name":"Spinach Bunch"}]');
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t11b','SUCCEEDED',v_order::text)
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t11b','RAISED',SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
    END;
END $$;
RESET ROLE;

DO $$
DECLARE a record; b record; v_qty NUMERIC;
BEGIN
    SELECT * INTO a FROM wof14_calls WHERE key='wof14-t11a';
    IF a.status='RAISED' AND a.detail LIKE '%INVALID_QUANTITY_FOR_UNIT%' THEN
        RAISE NOTICE 'VERDICT|T11a|PASS|fractional bunch quantity rejected: %',a.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T11a|FAIL|fractional non-kg quantity was not rejected: status=% detail=%',a.status,a.detail;
    END IF;

    SELECT * INTO b FROM wof14_calls WHERE key='wof14-t11b';
    IF b.status='SUCCEEDED' THEN
        SELECT quantity INTO v_qty FROM order_items WHERE order_id=b.detail::uuid;
        IF v_qty=1 THEN
            RAISE NOTICE 'VERDICT|T11b|PASS|whole bunch quantity accepted';
        ELSE
            RAISE NOTICE 'VERDICT|T11b|FAIL|stored whole-unit quantity=%',v_qty;
        END IF;
    ELSE
        RAISE NOTICE 'VERDICT|T11b|FAIL|whole bunch checkout rejected: %',b.detail;
    END IF;
END $$;

-- T11c..T11f: representative regressions for EVERY remaining ListingPortal
-- unit (litre, dozen, piece, 100g) — whole quantities accepted, fractional
-- quantities rejected. The business rule is UNCHANGED (kg/kilogram quarter-
-- step; every other unit whole numbers), per the adversarial-review
-- instruction to widen coverage only.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE
    v_order UUID; v_key TEXT;
    v_units TEXT[][] := ARRAY[
        ['t11c','litre','33333333-3333-3333-3333-333333333337','2','0.5','8000'],
        ['t11d','dozen','33333333-3333-3333-3333-333333333338','2','0.25','11000'],
        ['t11e','piece','33333333-3333-3333-3333-333333333339','3','0.5','9000'],
        ['t11f','100g','33333333-3333-3333-3333-33333333333a','2','0.25','3000']
    ];
    v_row TEXT[];
    v_whole_ok BOOLEAN; v_frac_raised BOOLEAN; v_qty NUMERIC;
BEGIN
    FOREACH v_row SLICE 1 IN ARRAY v_units
    LOOP
        -- whole quantity must be accepted
        v_key := 'wof14-' || v_row[1] || 'w-' || (SELECT nonce FROM wof14_run);
        BEGIN
            v_order := public.process_checkout(
                p_total_amount := v_row[6]::INTEGER, p_farmer_tip := 0,
                p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
                p_idempotency_key := v_key,
                p_items := jsonb_build_array(jsonb_build_object(
                    'product_id', v_row[3], 'quantity', v_row[4]::NUMERIC,
                    'price_locked', 1, 'name', 'Unit Test')));
            v_whole_ok := TRUE;
            SELECT quantity INTO v_qty FROM order_items WHERE order_id=v_order;
        EXCEPTION WHEN OTHERS THEN
            v_whole_ok := FALSE; v_qty := NULL;
        END;

        -- fractional quantity must be rejected
        v_key := 'wof14-' || v_row[1] || 'f-' || (SELECT nonce FROM wof14_run);
        BEGIN
            v_order := public.process_checkout(
                p_total_amount := v_row[6]::INTEGER, p_farmer_tip := 0,
                p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
                p_idempotency_key := v_key,
                p_items := jsonb_build_array(jsonb_build_object(
                    'product_id', v_row[3], 'quantity', v_row[4]::NUMERIC / 4,
                    'price_locked', 1, 'name', 'Unit Test')));
            v_frac_raised := FALSE;
        EXCEPTION WHEN OTHERS THEN
            v_frac_raised := (SQLERRM LIKE '%INVALID_QUANTITY%');
        END;

        IF v_whole_ok AND v_qty = v_row[4]::NUMERIC AND v_frac_raised THEN
            RAISE NOTICE 'VERDICT|%|PASS|% unit: whole % accepted, fractional rejected', v_row[1], v_row[2], v_row[4];
        ELSE
            RAISE NOTICE 'VERDICT|%|FAIL|% unit: whole_ok=% qty=% frac_rejected=%', v_row[1], v_row[2], v_whole_ok, v_qty, v_frac_raised;
        END IF;
    END LOOP;
END $$;
RESET ROLE;
