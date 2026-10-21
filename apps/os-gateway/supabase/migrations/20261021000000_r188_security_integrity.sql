-- ============================================================================
-- Migration: 20261021000000_r188_security_integrity.sql
-- Directives: AM-1, AM-2, AM-3, AM-4 (Dispatch r187, GitHub Issue #103)
-- Description:
--   AM-1: Drops public-read policies on coupons/discount_codes and revokes
--         direct SELECT from anon and authenticated.
--   AM-2: Dynamic pg_proc revocation of EXECUTE on validate_discount,
--         consume_discount, etc. from authenticated, anon, PUBLIC.
--   AM-3: Dynamic pg_proc revocation of EXECUTE on reserve_inventory and
--         release_inventory from authenticated, anon, PUBLIC.
--   AM-4: name_telugu residual backfill (x9) for catalog completeness.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- AM-1: COUPON / DISCOUNT CODES RLS LOCKDOWN & PRIVILEGE REVOCATION
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    -- 1. Table: coupons
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'coupons'
    ) THEN
        DROP POLICY IF EXISTS "Coupons are viewable by anyone" ON public.coupons;
        DROP POLICY IF EXISTS "public_read_active_coupons" ON public.coupons;
        DROP POLICY IF EXISTS "Allow anon read active coupons" ON public.coupons;

        ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;

        REVOKE ALL ON TABLE public.coupons FROM PUBLIC, anon, authenticated;

        DROP POLICY IF EXISTS "service_role_manage_coupons" ON public.coupons;
        CREATE POLICY "service_role_manage_coupons" ON public.coupons
            FOR ALL TO service_role USING (true) WITH CHECK (true);

        RAISE NOTICE 'AM-1: coupons table secured with strict RLS and service_role policy.';
    END IF;

    -- 2. Table: discount_codes
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'discount_codes'
    ) THEN
        DROP POLICY IF EXISTS "public_read_active_discount_codes" ON public.discount_codes;
        DROP POLICY IF EXISTS "Allow anon read active discount codes" ON public.discount_codes;
        DROP POLICY IF EXISTS "Public can view active discount codes" ON public.discount_codes;

        ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;

        REVOKE ALL ON TABLE public.discount_codes FROM PUBLIC, anon, authenticated;

        DROP POLICY IF EXISTS "service_role_manage_discount_codes" ON public.discount_codes;
        CREATE POLICY "service_role_manage_discount_codes" ON public.discount_codes
            FOR ALL TO service_role USING (true) WITH CHECK (true);

        RAISE NOTICE 'AM-1: discount_codes table secured with strict RLS and service_role policy.';
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- AM-2: REVOKE EXECUTE ON validate_discount FROM authenticated (DYNAMIC 42725 SAFE)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' 
          AND p.proname IN ('validate_discount', 'consume_discount', 'validate_discount_code', 'validate_coupon')
    ) LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated;', r.proname, r.args);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO service_role;', r.proname, r.args);
        RAISE NOTICE 'AM-2: Revoked EXECUTE on public.%(%) from PUBLIC, anon, authenticated', r.proname, r.args;
    END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- AM-3: REVOKE EXECUTE ON INVENTORY RPCS FROM authenticated (DYNAMIC 42725 SAFE)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' 
          AND p.proname IN ('reserve_inventory', 'release_inventory')
    ) LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated;', r.proname, r.args);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO service_role;', r.proname, r.args);
        RAISE NOTICE 'AM-3: Revoked EXECUTE on public.%(%) from PUBLIC, anon, authenticated', r.proname, r.args;
    END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- AM-4: NAME_TELUGU RESIDUAL BACKFILL (x9)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'name_telugu'
    ) THEN
        UPDATE public.products SET name_telugu = 'వరి' WHERE (name ILIKE '%rice%' OR name ILIKE '%paddy%') AND (name_telugu IS NULL OR name_telugu = '');
        UPDATE public.products SET name_telugu = 'మామిడి' WHERE (name ILIKE '%mango%') AND (name_telugu IS NULL OR name_telugu = '');
        UPDATE public.products SET name_telugu = 'గోంగూర' WHERE (name ILIKE '%gongura%' OR name ILIKE '%sorrel%') AND (name_telugu IS NULL OR name_telugu = '');
        UPDATE public.products SET name_telugu = 'చిరుధాన్యాలు' WHERE (name ILIKE '%millet%') AND (name_telugu IS NULL OR name_telugu = '');
        UPDATE public.products SET name_telugu = 'పప్పులు' WHERE (name ILIKE '%dal%' OR name ILIKE '%pulse%' OR name ILIKE '%lentil%') AND (name_telugu IS NULL OR name_telugu = '');
        UPDATE public.products SET name_telugu = 'మునగాకు' WHERE (name ILIKE '%moringa leaf%' OR name ILIKE '%moringa leaves%') AND (name_telugu IS NULL OR name_telugu = '');
        UPDATE public.products SET name_telugu = 'బూడిదగుమ్మడి' WHERE (name ILIKE '%ash gourd%' OR name ILIKE '%winter melon%') AND (name_telugu IS NULL OR name_telugu = '');
        UPDATE public.products SET name_telugu = 'కాకరకాయ' WHERE (name ILIKE '%bitter gourd%' OR name ILIKE '%karela%') AND (name_telugu IS NULL OR name_telugu = '');
        UPDATE public.products SET name_telugu = 'అల్లం' WHERE (name ILIKE '%ginger%' OR name ILIKE '%adrak%') AND (name_telugu IS NULL OR name_telugu = '');
        RAISE NOTICE 'AM-4: Residual 9 produce name_telugu backfilled successfully.';
    END IF;
END $$;
