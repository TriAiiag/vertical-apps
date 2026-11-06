-- WO-F14 T08: unauthorized direct RPC invocation is denied.
--   T08a: anon role (PostgREST's unauthenticated principal) -> 42501
--   T08b: authenticated role with NO JWT context -> the function's own
--         UNAUTHENTICATED guard fires
-- EXPECT baseline AND fix: PASS (grants are already correct; guard preserved).
-- T08a
SET ROLE anon;
DO $$
BEGIN
    BEGIN
        PERFORM public.process_checkout(
            p_total_amount := 10500, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := 'wof14-t08a',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
        RAISE NOTICE 'VERDICT|T08a|FAIL|anon executed process_checkout';
    EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE 'VERDICT|T08a|PASS|denied to anon: % [%]', SQLERRM, SQLSTATE;
        WHEN OTHERS THEN
            RAISE NOTICE 'VERDICT|T08a|FAIL|unexpected error for anon: % [%]', SQLERRM, SQLSTATE;
    END;
END $$;
RESET ROLE;

-- T08b: authenticated role, but no request.jwt.* context at all
SET ROLE authenticated;
DO $$
BEGIN
    BEGIN
        PERFORM public.process_checkout(
            p_total_amount := 10500, p_farmer_tip := 0,
            p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
            p_idempotency_key := 'wof14-t08b',
            p_items := '[{"product_id":"33333333-3333-3333-3333-333333333331","quantity":2,"price_locked":5000,"name":"Tomatoes"}]');
        RAISE NOTICE 'VERDICT|T08b|FAIL|call without JWT context was not rejected by the auth.uid() guard';
    EXCEPTION WHEN OTHERS THEN
        IF position('UNAUTHENTICATED' in SQLERRM) > 0 THEN
            RAISE NOTICE 'VERDICT|T08b|PASS|rejected: % [%]', SQLERRM, SQLSTATE;
        ELSE
            RAISE NOTICE 'VERDICT|T08b|FAIL|unexpected error: % [%]', SQLERRM, SQLSTATE;
        END IF;
    END;
END $$;
RESET ROLE;
