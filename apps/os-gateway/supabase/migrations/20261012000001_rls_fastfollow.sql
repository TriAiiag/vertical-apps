-- ============================================================================
-- RLS Fast-Follow: lockdown of Security-Advisor-flagged tables (issue #103)
-- 2026-10-12 · filed by Z (verification seat) with live receipts on #103
--
-- Context: the Supabase Security Advisor flags three public tables with RLS
-- not enabled:
--   public.escrow_ledger, public.coupon_reservations,
--   public._paise_migration_audit_20261001
-- A read-only anon-key probe (receipts on #103) confirmed escrow_ledger and
-- the paise audit table return live rows to unauthenticated callers;
-- coupon_reservations is reachable (HTTP 200) and currently empty.
--
-- Why this is safe: every application access to these tables is server-side
-- via the service-role client (getSupabaseServerAdmin —
-- checkout-service.ts:116/178, cron/payout-reconciliation/route.ts:24),
-- which bypasses RLS. No browser, SPA, or native code path references them.
-- The table REVOKEs mirror 20261009000000_webhook_hardening.sql:294-295 and
-- the service-role policies mirror 20260825000000_add_missing_rls.sql
-- (sections 3 and 26).
--
-- Idempotent: safe to re-run. ENABLE ROW LEVEL SECURITY is a no-op when
-- already enabled, policies are existence-guarded, REVOKEs are idempotent.
-- The dashboard SQL Editor keeps working: table owners bypass RLS unless
-- FORCE ROW LEVEL SECURITY is set (it is not, here).
-- ============================================================================

-- 1. Enable RLS (deny-by-default for anon/authenticated)
ALTER TABLE public.escrow_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._paise_migration_audit_20261001 ENABLE ROW LEVEL SECURITY;

-- 2. service_role passthrough policies
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'escrow_ledger'
          AND policyname = 'service_role_all_escrow'
    ) THEN
        CREATE POLICY service_role_all_escrow ON public.escrow_ledger
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'coupon_reservations'
          AND policyname = 'service_role_all_coupon_reservations'
    ) THEN
        CREATE POLICY service_role_all_coupon_reservations
            ON public.coupon_reservations
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = '_paise_migration_audit_20261001'
          AND policyname = 'service_role_all_paise_audit'
    ) THEN
        CREATE POLICY service_role_all_paise_audit
            ON public._paise_migration_audit_20261001
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 3. Defense-in-depth: strip PostgREST grants from anon/authenticated
REVOKE ALL ON PUBLIC.escrow_ledger FROM anon, authenticated;
REVOKE ALL ON PUBLIC.coupon_reservations FROM anon, authenticated;
REVOKE ALL ON PUBLIC._paise_migration_audit_20261001 FROM anon, authenticated;
