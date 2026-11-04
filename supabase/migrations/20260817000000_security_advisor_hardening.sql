-- =========================================================================
-- JAYEON OS: SUPABASE SECURITY ADVISOR FULL REMEDIATION & HARDENING
-- Timestamp: 2026-08-17
-- Resolves all Supabase Database Linter findings:
-- 1. Revokes execute privileges on functions from PUBLIC/anon/authenticated
-- 2. Sets search_path = public, pg_temp on all public functions
-- 3. Enables security_invoker = true on all views
-- 4. Enables RLS on unguarded public tables
-- 5. Hardens permissive RLS policies by binding them strictly to service_role
-- =========================================================================

-- ─── 1. FIX POSTGRES 'PUBLIC' PRIVILEGE LEAK (Anon RPC Protection) ───────
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM authenticated;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;

-- ─── 2. FIX FUNCTION SEARCH_PATHS (Prevents search_path Hijacking) ────────
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN (
        SELECT 
            n.nspname AS s_name, 
            p.proname AS f_name, 
            pg_get_function_identity_arguments(p.oid) AS f_args
        FROM pg_proc p 
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' 
          AND p.prokind = 'f'
    ) LOOP
        BEGIN
            EXECUTE format('ALTER FUNCTION %I.%I(%s) SET search_path = public, pg_temp;', r.s_name, r.f_name, r.f_args);
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END LOOP;
END $$;

-- ─── 3. CONVERT VIEWS TO SECURITY INVOKER (Respects Caller RLS) ──────────
DO $$
DECLARE v text;
BEGIN
    FOREACH v IN ARRAY ARRAY[
        'sleeping_customers',
        'customer_city_summary',
        'remedy_effectiveness',
        'embedding_index_status',
        'arbiter_decision_summary',
        'arbiter_escalation_rate',
        'training_export',
        'weekly_orders',
        'weekly_harvest_needed'
    ] LOOP
        IF EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = v) THEN
            EXECUTE format('ALTER VIEW public.%I SET (security_invoker = true);', v);
        END IF;
    END LOOP;
END $$;

-- ─── 4. ENABLE RLS ON ALL PUBLIC TABLES ──────────────────────────────────
ALTER TABLE IF EXISTS public.distillation_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.execution_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.platform_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.biological_formulas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.scouting_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'distillation_pairs', 'execution_runs', 'platform_expenses', 
        'biological_formulas', 'scouting_logs'
    ] LOOP
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_svc_all', tbl);
            EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);', tbl || '_svc_all', tbl);
        END IF;
    END LOOP;
END $$;

-- ─── 5. TIGHTEN PERMISSIVE RLS POLICIES (DYNAMIC SCHEMA-AWARE) ───────────
DO $$
BEGIN
    -- Farmers
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'farmers') THEN
        DROP POLICY IF EXISTS "Enable insert for all" ON public.farmers;
        DROP POLICY IF EXISTS "Enable update for self" ON public.farmers;
        -- r241 repair: farmers_update_self already exists in prod (off-book
        -- consolidated-RLS session); unguarded CREATE aborted the whole file.
        DROP POLICY IF EXISTS "farmers_update_self" ON public.farmers;
        CREATE POLICY "farmers_update_self" ON public.farmers 
            FOR UPDATE TO authenticated 
            USING (auth.uid() = user_id) 
            WITH CHECK (auth.uid() = user_id);
    END IF;

    -- Wallets
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'wallet_transactions') THEN
        DROP POLICY IF EXISTS "System full transaction access" ON public.wallet_transactions;
        DROP POLICY IF EXISTS "wallet_tx_service" ON public.wallet_transactions;
        CREATE POLICY "wallet_tx_service" ON public.wallet_transactions 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'wallets') THEN
        DROP POLICY IF EXISTS "System full access" ON public.wallets;
        DROP POLICY IF EXISTS "wallets_service" ON public.wallets;
        CREATE POLICY "wallets_service" ON public.wallets 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- Knowledge Base & Training Lake
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'knowledge_vault') THEN
        DROP POLICY IF EXISTS "Allow authed insert kb" ON public.knowledge_vault;
        DROP POLICY IF EXISTS "kb_service_insert" ON public.knowledge_vault;
        CREATE POLICY "kb_service_insert" ON public.knowledge_vault 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'training_data_lake') THEN
        DROP POLICY IF EXISTS "training_data_lake_insert_policy" ON public.training_data_lake;
        DROP POLICY IF EXISTS "training_data_lake_service_insert" ON public.training_data_lake;
        CREATE POLICY "training_data_lake_service_insert" ON public.training_data_lake 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- Disease Detections & Field Observations
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'disease_detections') THEN
        DROP POLICY IF EXISTS "Enable all for service key" ON public.disease_detections;
        DROP POLICY IF EXISTS "Enable insert for all" ON public.disease_detections;
        DROP POLICY IF EXISTS "disease_detections_service" ON public.disease_detections;
        CREATE POLICY "disease_detections_service" ON public.disease_detections 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'field_observations') THEN
        DROP POLICY IF EXISTS "field_observations: Service role full access" ON public.field_observations;
        DROP POLICY IF EXISTS "field_observations_service" ON public.field_observations;
        CREATE POLICY "field_observations_service" ON public.field_observations 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- Addresses & Wishlists
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'saved_addresses') THEN
        DROP POLICY IF EXISTS "Addresses write based on phone" ON public.saved_addresses;
        DROP POLICY IF EXISTS "saved_addresses_service" ON public.saved_addresses;
        CREATE POLICY "saved_addresses_service" ON public.saved_addresses 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'wishlist_items') THEN
        DROP POLICY IF EXISTS "Wishlist write based on phone" ON public.wishlist_items;
        DROP POLICY IF EXISTS "wishlist_items_service" ON public.wishlist_items;
        CREATE POLICY "wishlist_items_service" ON public.wishlist_items 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- Product Reviews
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'product_reviews') THEN
        DROP POLICY IF EXISTS "Allow authenticated users to insert reviews" ON public.product_reviews;
        DROP POLICY IF EXISTS "product_reviews_service" ON public.product_reviews;
        CREATE POLICY "product_reviews_service" ON public.product_reviews 
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;
