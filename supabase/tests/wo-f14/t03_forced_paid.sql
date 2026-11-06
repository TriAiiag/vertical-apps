-- WO-F14 T03: authenticated caller sets payment_status to 'PAID' at creation.
-- Everything else is legitimate (correct total, prices, PENDING-eligible rail)
-- so ONLY the payment-state assertion is under test.
-- EXPECT baseline: order created with payment_status='PAID' -> FAIL (F-14)
-- EXPECT fix:      initial state is derived, 'PAID' rejected -> PASS
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
DO $$
DECLARE v_order uuid; v_key text;
BEGIN
    v_key := 'wof14-t03-' || (SELECT nonce FROM wof14_run);
    BEGIN
        v_order := public.process_checkout(
            p_total_amount := 10000, p_farmer_tip := 0,
            p_payment_method := 'RAZORPAY',
            p_payment_status := 'PAID',   -- caller declares payment successful
            p_idempotency_key := v_key,
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t03', 'RAISED', SQLERRM||' ['||SQLSTATE||']')
        ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
        RETURN;
    END;
    INSERT INTO wof14_calls (key,status,detail) VALUES ('wof14-t03', 'SUCCEEDED', v_order::text)
    ON CONFLICT (key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, num1=EXCLUDED.num1, called_at=NOW();
END $$;
RESET ROLE;

DO $$
DECLARE c record; v_status text;
BEGIN
    SELECT * INTO c FROM wof14_calls WHERE key='wof14-t03';
    IF c.status = 'SUCCEEDED' THEN
        SELECT payment_status INTO v_status FROM orders WHERE idempotency_key='wof14-t03-' || (SELECT nonce FROM wof14_run);
        RAISE NOTICE 'VERDICT|T03|FAIL|order % created directly in payment_status=%', c.detail, v_status;
    ELSE
        RAISE NOTICE 'VERDICT|T03|PASS|rejected: %', c.detail;
    END IF;
END $$;
