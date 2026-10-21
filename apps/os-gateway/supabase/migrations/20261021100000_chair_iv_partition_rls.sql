-- ============================================================================
-- Migration: 20261021100000_chair_iv_partition_rls.sql
-- Chair amendment (Verdict r192, GitHub Issue #103): the intelligence vault
-- partition family stores farmer_id + raw prompt/response content (AI Q&A
-- logs). It was created without RLS in 20260818100006. The 20260825000000
-- add_missing_rls pass DID enumerate this family (rls_tables array L49-50,
-- service_role FOREACH L147-152) but only via dynamic EXECUTE format() —
-- invisible to the static rls-audit scanner — and that migration was never
-- applied to the live database (docs/runbooks/escrow-convergence-and-purge-
-- sitting.md L98). This migration lands the protection as STATIC, scanner-
-- visible DDL on both the chain and live. The r191 allowlist entry claiming
-- "no customer records" was FALSE and is removed in the same change set.
-- Also brings _paise_migration_audit_20261001 under RLS: it stores per-row
-- pre-migration price/discount NUMERIC values (reversibility record, not
-- counts), so its allowlist justification was inaccurate too. The table is
-- retained deliberately (F18 forensic record + migration re-run sentinel
-- per the escrow runbook); administrative access via service_role policy.
-- Treatment: deny-by-default for anon/authenticated on all covered tables.
-- No application reader or writer exists for these families (verified r192);
-- any future feature must add an explicit, reviewed policy first.
-- NOTE for future partitions: RLS does not propagate to new partitions.
-- Any future CREATE TABLE ... PARTITION OF intelligence_vault_partitioned
-- must repeat the ENABLE ROW LEVEL SECURITY + service_role policy pattern.
-- Statements are intentionally STATIC (not EXECUTE format) so that the
-- rls-audit regex scanner can verify protection state from source.
-- ============================================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'intelligence_vault_partitioned'
    ) THEN
        ALTER TABLE public.intelligence_vault_partitioned ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "service_role_manage_iv_partition" ON public.intelligence_vault_partitioned;
        CREATE POLICY "service_role_manage_iv_partition" ON public.intelligence_vault_partitioned
            FOR ALL TO service_role USING (true) WITH CHECK (true);
        RAISE NOTICE 'chair r192: RLS enabled on intelligence_vault_partitioned.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'iv_2026_06'
    ) THEN
        ALTER TABLE public.iv_2026_06 ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "service_role_manage_partition" ON public.iv_2026_06;
        CREATE POLICY "service_role_manage_partition" ON public.iv_2026_06
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'iv_2026_07'
    ) THEN
        ALTER TABLE public.iv_2026_07 ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "service_role_manage_partition" ON public.iv_2026_07;
        CREATE POLICY "service_role_manage_partition" ON public.iv_2026_07
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'iv_2026_08'
    ) THEN
        ALTER TABLE public.iv_2026_08 ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "service_role_manage_partition" ON public.iv_2026_08;
        CREATE POLICY "service_role_manage_partition" ON public.iv_2026_08
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = '_paise_migration_audit_20261001'
    ) THEN
        ALTER TABLE public._paise_migration_audit_20261001 ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "service_role_manage_paise_audit" ON public._paise_migration_audit_20261001;
        CREATE POLICY "service_role_manage_paise_audit" ON public._paise_migration_audit_20261001
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;
