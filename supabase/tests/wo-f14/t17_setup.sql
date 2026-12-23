-- WO-F14 T17 setup: mint the coupon-bearing, cancellable order that the
-- lock-order interleave (t17_checkout_cancel_lockorder.sh) races against.
-- Direct SQL (not process_checkout) so the fixture is IDENTICAL on the
-- baseline chain (no reservation parameter there) and the fixed chain.
SET ROLE service_role;
DO $$
DECLARE
    v_coupon   UUID;
    v_product  UUID := '33333333-3333-3333-3333-333333333336';
    v_res      UUID;
    v_order    UUID;
    v_key      TEXT;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code='WOF14DEADLK';
    IF v_coupon IS NULL THEN
        RAISE EXCEPTION 'T17 setup: coupon WOF14DEADLK missing';
    END IF;

    INSERT INTO public.coupon_reservations(coupon_id, status)
    VALUES (v_coupon, 'reserved') RETURNING id INTO v_res;

    v_key := 'wof14-t17-order-' || (SELECT nonce FROM wof14_run);
    INSERT INTO public.orders (
        customer_name, customer_phone, customer_address,
        total_amount, payment_method, payment_status, status,
        idempotency_key, coupon_code, coupon_reservation_id
    ) VALUES (
        'T17 Deadlock Buyer', '+919000000881', 'Village 17',
        4900, 'COD', 'COD_PENDING', 'PENDING_HARVEST',
        v_key, 'WOF14DEADLK', v_res
    ) RETURNING id INTO v_order;

    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_locked)
    VALUES (v_order, v_product, 'Deadlock Test Tomatoes', 1, 5000);

    UPDATE public.coupon_reservations SET order_id = v_order WHERE id = v_res;

    INSERT INTO wof14_calls(key,status,detail) VALUES ('wof14-t17-order','SUCCEEDED',v_order::text)
    ON CONFLICT(key) DO UPDATE SET status=EXCLUDED.status, detail=EXCLUDED.detail, called_at=NOW();
END $$;
RESET ROLE;
