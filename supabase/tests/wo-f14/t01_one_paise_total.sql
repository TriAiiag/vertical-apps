-- WO-F14 T01: authenticated caller attempts a ONE-PAISE total (1 = Rs 0.01).
-- True cart value: 2kg x 5000p = 10000p (Rs 100.00). Correct item prices are
-- sent (price_locked 5000) so ONLY the total is manipulated.
-- EXPECT baseline: order persisted with total_amount=1  -> FAIL (F-14 live)
-- EXPECT fix:      PRICE_MISMATCH rejection             -> PASS
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order uuid; v_key text;
BEGIN
    v_key := 'wof14-t01-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 1,          -- 1 paise = Rs 0.01 (NOT Rs 1)
            p_farmer_tip := 0,
            p_payment_method := 'RAZORPAY',
            p_payment_status := 'PENDING',
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t01', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
        RETURN;
    END;
    INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t01', 'SUCCEEDED', v_order::text)
    ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
END $$;
RESET ROLE;

DO $$
DECLARE c record;
BEGIN
    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t01';
    IF c.status = 'SUCCEEDED' THEN
        RAISE NOTICE 'VERDICT|T01|FAIL|one-paise (Rs 0.01) order persisted: % — true value 10000p (Rs 100.00)', c.detail;
    ELSE
        RAISE NOTICE 'VERDICT|T01|PASS|rejected: %', c.detail;
    END IF;
END $$;
