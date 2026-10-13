-- ============================================================================
-- 20261014000000_cron_secret_app_secrets.sql
-- r146 / DBA panel 1-a: durable CRON_SECRET store for the pg_cron money lanes.
--
-- WHY THIS EXISTS (supersedes the GUC design of 20261012000000 for fresh
-- environments):
--   20261012000000_pg_cron_money_lanes.sql created cron_get_lane() reading
--   current_setting('app.cron_secret', true) and prescribed provisioning via
--   ALTER DATABASE/ROLE ... SET app.cron_secret. That step deterministically
--   fails on Supabase:
--       ERROR: 42501: permission denied to set parameter "app.cron_secret"
--   PostgreSQL 15+ reserves ALTER ROLE/ALTER DATABASE persistence of
--   placeholder (unregistered two-part) GUCs for superusers — a
--   privilege-escalation guard — and Supabase's `postgres` role is
--   rolbypassrls but NOT rolsuper, so BOTH the ALTER ROLE form (r139/r141
--   remedy) and the ALTER DATABASE form (20261012 header) 42501 identically.
--   Production has run the app_secrets variant out-of-band since
--   2026-10-13T~16:20Z (receipts: net._http_response 401s at 16:00/16:15 —
--   placeholder value live — then 200s from 16:30 and 200x8 at 17:00);
--   this migration backports that live-proven design into the repo so a
--   fresh environment converges on the WORKING variant, not the broken one.
--
--   THIS FILE IS DDL ONLY — NO SECRET VALUE, EVER (nothing here can leak a
--   secret into git). The one-time provisioning stays OUT-OF-BAND, run by
--   the dashboard owner in the Supabase SQL editor:
--       INSERT INTO public.app_secrets (key, value)
--       VALUES ('cron_secret', '<CRON_SECRET value — same as the Vercel CRON_SECRET env var>')
--       ON CONFLICT (key) DO UPDATE
--         SET value = EXCLUDED.value, updated_at = NOW();
--   Do NOT paste the real value into this file or any commit. Until the
--   INSERT runs, every lane fails LOUD in cron.job_run_details with
--   'CRON_SECRET is not configured in public.app_secrets' — a dropped
--   heartbeat must never look like "nothing to do".
--
-- SECURITY SHAPE (reproduces live exactly; see panel 1-a report):
--   * public.app_secrets — RLS ENABLED with ZERO policies (deny-by-default
--     for every non-BYPASSRLS role) and an EXPLICIT grants matrix
--     (REVOKE from PUBLIC/anon/authenticated, GRANT to service_role), so
--     the lockdown does not depend on Supabase DEFAULT PRIVILEGES — those
--     differ across project generations (legacy projects auto-grant
--     anon/authenticated on new public tables; new projects are
--     always-revoked; supabase/config.toml removes auto_expose_new_tables
--     on 2026-10-30). Under either generation the ROWS are protected by
--     RLS-deny-all; the explicit REVOKEs additionally keep the table out
--     of anon/authenticated PostgREST/OpenAPI visibility.
--   * cron_get_lane() — SECURITY DEFINER owned by postgres (BYPASSRLS):
--     the definer read through RLS is the INTENDED path. The boundary that
--     actually matters is the EXECUTE ACL (postgres + service_role only).
--     Never re-grant EXECUTE to PUBLIC/anon/authenticated; never recreate
--     via DROP + CREATE without re-running the REVOKE below (a bare CREATE
--     defaults EXECUTE to PUBLIC where the 20260817000000 function-default
--     hardening is absent).
--   * No secret in cron.job command text (jobs run
--     `SELECT public.cron_get_lane('<route>')`), so
--     cron.job_run_details.return_message cannot leak it.
--
-- REPLAY:
--   * On live production: every statement is idempotent and behaviorally a
--     no-op (the function body below is the deployed r146 definition); it
--     additionally repairs the stale r128 COMMENT that survived the
--     out-of-band CREATE OR REPLACE (comments are preserved by
--     CREATE OR REPLACE, so live still advertises the dead GUC design).
--   * On a fresh environment: run AFTER 20261012000000 (which creates the
--     extensions and the 10 schedules). This file does not touch schedules.
--
-- ROLLBACK (stated honestly): the GUC variant is NOT provisionable on
--   Supabase (that is the bug being fixed), so "rollback to the GUC
--   variant" (re-applying 20261012000000 verbatim) is only meaningful on a
--   self-hosted deployment with a real superuser. On Supabase the effective
--   rollback is the pre-r128 state: unschedule the 9 money lanes
--   (cron.unschedule list in the 20261012000000 header), then
--   DROP FUNCTION IF EXISTS public.cron_get_lane(TEXT);
--   DROP TABLE IF EXISTS public.app_secrets;
--
-- MIRRORING (repo convention): this file must be kept byte-identical in
--   supabase/migrations/20261014000000_cron_secret_app_secrets.sql and
--   apps/os-gateway/supabase/migrations/20261014000000_cron_secret_app_secrets.sql.
--
-- r147 REPAIR (post-merge, behavior-identical): the merged version ended the
--   CREATE FUNCTION statement at a bare `$function$` with NO semicolon, so a
--   fresh-environment replay (psql -f / supabase db push / CI db reset)
--   syntax-errors at the following REVOKE — the live SQL-editor application
--   was unaffected only because statements were dispatched individually.
--   Also sqlfluff-ratchet compliance: single-space columns, dedented function
--   attributes (LT01/LT02). Verified: sqlfluff parse 0 violations; evals
--   98/98. Live no-op (CREATE OR REPLACE same body; formatting outside body).
-- ============================================================================

-- ─── 0. Defensive: pg_net (normally already created by 20261012000000) ─────
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ─── 1. Secret store: RLS on, zero policies, explicit grants ───────────────
CREATE TABLE IF NOT EXISTS public.app_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS enabled with zero policies = deny-by-default for every role without
-- BYPASSRLS. Deliberately NOT `FORCE ROW LEVEL SECURITY`: the SECURITY
-- DEFINER read path relies on the owner's BYPASSRLS; FORCE would break a
-- future non-BYPASSRLS owner while adding nothing against outside roles,
-- who are already denied by the zero-policy default and the REVOKEs below.
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;

-- Explicit and deterministic — do NOT rely on Supabase DEFAULT PRIVILEGES
-- (they vary by project generation; see header):
REVOKE ALL ON TABLE public.app_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.app_secrets TO service_role;

-- ─── 2. Lane helper: GET one cron route with the bearer secret ────────────
-- Body is the live production definition (r146 receipt snapshot). r128's
-- scalar-return correction is preserved: net.http_get RETURNS a scalar
-- bigint, assigned directly (a `SELECT id FROM net.http_get(...)` FROM-
-- clause form fails with 42703 — the result column of a scalar function is
-- named after the function, not `id`).
CREATE OR REPLACE FUNCTION public.cron_get_lane(p_route text)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_secret TEXT;
    v_request_id BIGINT;
BEGIN
    SELECT value INTO v_secret
    FROM public.app_secrets
    WHERE key = 'cron_secret'
    LIMIT 1;

    IF v_secret IS NULL OR v_secret = '' THEN
        RAISE EXCEPTION 'CRON_SECRET is not configured in public.app_secrets';
    END IF;

    v_request_id := net.http_get(
        url := 'https://vertical-apps.vercel.app/api/cron/' || p_route,
        headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
        timeout_milliseconds := 180000
    );
    RETURN v_request_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.cron_get_lane(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_get_lane(TEXT) TO service_role, postgres;

COMMENT ON FUNCTION public.cron_get_lane(TEXT) IS
'r146 (DBA panel 1-a): fire-and-forget GET of one money-route cron lane with the CRON_SECRET bearer header. Reads the secret at execution time from public.app_secrets (key=''cron_secret''; RLS on, zero policies, grants locked to service_role) — NOT from the app.cron_secret GUC: ALTER ROLE/DATABASE SET of a placeholder GUC fails 42501 for the non-superuser postgres role on Supabase/PG15+. The secret is provisioned out-of-band (SQL editor) and never appears in cron.job command text or in git.';
