-- Supplemental RC1 role assurance. Disposable native PG17 only; never live SQL.
BEGIN;
DO $$
BEGIN
    IF pg_catalog.has_function_privilege('anon', 'public.th_checkout_rpc_digest(text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('authenticated', 'public.th_checkout_rpc_digest(text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('service_role', 'public.th_checkout_rpc_digest(text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('anon', 'public.th_checkout_principal_scope(uuid,text)', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('authenticated', 'public.th_checkout_principal_scope(uuid,text)', 'EXECUTE') IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('service_role', 'public.th_checkout_principal_scope(uuid,text)', 'EXECUTE') IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('anon', 'public.th_checkout_replay_claim(text,uuid,text,text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('authenticated', 'public.th_checkout_replay_claim(text,uuid,text,text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('service_role', 'public.th_checkout_replay_claim(text,uuid,text,text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('anon', 'public.th_checkout_replay_claim_release(text,uuid,uuid,text,text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('authenticated', 'public.th_checkout_replay_claim_release(text,uuid,uuid,text,text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('service_role', 'public.th_checkout_replay_claim_release(text,uuid,uuid,text,text,integer,uuid,text,jsonb,jsonb)', 'EXECUTE') IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('anon', 'public.th_checkout_order_digest(uuid)', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('authenticated', 'public.th_checkout_order_digest(uuid)', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('service_role', 'public.th_checkout_order_digest(uuid)', 'EXECUTE') IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('anon', 'public.th_checkout_pilot_policy()', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('authenticated', 'public.th_checkout_pilot_policy()', 'EXECUTE') IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF pg_catalog.has_function_privilege('service_role', 'public.th_checkout_pilot_policy()', 'EXECUTE') IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'RC1 effective ACL mismatch';
    END IF;
    IF EXISTS (SELECT FROM public.checkout_replay_claims WHERE idempotency_key = 'r465-rc1-role-probe-20261216')
        OR EXISTS (SELECT FROM public.orders WHERE idempotency_key = 'r465-rc1-role-probe-20261216') THEN
        RAISE EXCEPTION 'RC1 scratch key already exists';
    END IF;
END $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
    IF current_user <> 'anon' THEN RAISE EXCEPTION 'RC1 actor mismatch'; END IF;
    BEGIN
        PERFORM public.th_checkout_replay_claim('r465-rc1-role-probe-20261216', '10101010-1010-4010-8010-101010101010'::uuid, NULL::text, 'COD'::text, 0, NULL::uuid, NULL::text, '[]'::jsonb, NULL::jsonb);
        RAISE EXCEPTION 'RC1 denied role executed helper';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.th_checkout_replay_claim_release('r465-rc1-role-probe-20261216', '00000000-0000-0000-0000-000000000000'::uuid, '10101010-1010-4010-8010-101010101010'::uuid, NULL::text, 'COD'::text, 0, NULL::uuid, NULL::text, '[]'::jsonb, NULL::jsonb);
        RAISE EXCEPTION 'RC1 denied role executed helper';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
    IF current_user <> 'authenticated' THEN RAISE EXCEPTION 'RC1 actor mismatch'; END IF;
    BEGIN
        PERFORM public.th_checkout_replay_claim('r465-rc1-role-probe-20261216', '10101010-1010-4010-8010-101010101010'::uuid, NULL::text, 'COD'::text, 0, NULL::uuid, NULL::text, '[]'::jsonb, NULL::jsonb);
        RAISE EXCEPTION 'RC1 denied role executed helper';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.th_checkout_replay_claim_release('r465-rc1-role-probe-20261216', '00000000-0000-0000-0000-000000000000'::uuid, '10101010-1010-4010-8010-101010101010'::uuid, NULL::text, 'COD'::text, 0, NULL::uuid, NULL::text, '[]'::jsonb, NULL::jsonb);
        RAISE EXCEPTION 'RC1 denied role executed helper';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END $$;
RESET ROLE;
DO $$
BEGIN
    IF EXISTS (SELECT FROM public.checkout_replay_claims WHERE idempotency_key = 'r465-rc1-role-probe-20261216') THEN
        RAISE EXCEPTION 'RC1 denial wrote claim';
    END IF;
END $$;
SET LOCAL ROLE service_role;
DO $$
DECLARE r record; n integer;
BEGIN
    IF current_user <> 'service_role' THEN RAISE EXCEPTION 'RC1 actor mismatch'; END IF;
    SELECT * INTO STRICT r FROM public.th_checkout_replay_claim('r465-rc1-role-probe-20261216', '10101010-1010-4010-8010-101010101010'::uuid, NULL::text, 'COD'::text, 0, NULL::uuid, NULL::text, '[]'::jsonb, NULL::jsonb);
    IF r.o_outcome IS DISTINCT FROM 'claimed' OR r.o_claim_token IS NULL OR r.o_order_id IS NOT NULL THEN
        RAISE EXCEPTION 'RC1 service first claim mismatch';
    END IF;
    SELECT public.th_checkout_replay_claim_release('r465-rc1-role-probe-20261216', '00000000-0000-0000-0000-000000000000'::uuid, '10101010-1010-4010-8010-101010101010'::uuid, NULL::text, 'COD'::text, 0, NULL::uuid, NULL::text, '[]'::jsonb, NULL::jsonb) INTO n;
    IF n IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'RC1 wrong token released'; END IF;
    SELECT public.th_checkout_replay_claim_release('r465-rc1-role-probe-20261216', r.o_claim_token, '10101010-1010-4010-8010-101010101010'::uuid, NULL::text, 'COD'::text, 0, NULL::uuid, NULL::text, '[]'::jsonb, NULL::jsonb) INTO n;
    IF n IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'RC1 valid release mismatch'; END IF;
END $$;
RESET ROLE;
DO $$
BEGIN
    IF EXISTS (SELECT FROM public.checkout_replay_claims WHERE idempotency_key = 'r465-rc1-role-probe-20261216')
        OR EXISTS (SELECT FROM public.orders WHERE idempotency_key = 'r465-rc1-role-probe-20261216') THEN
        RAISE EXCEPTION 'RC1 scratch residue';
    END IF;
END $$;
ROLLBACK;
SELECT 'PASS: RC1 supplemental role and claim release controls';
