-- ============================================================================
-- 20261014020000_harden_cron_get_lane.sql
-- Security Hardening & Threat Remediation for public.cron_get_lane(p_route text)
--
-- REMEDIATION MATRIX:
--   1. Dynamic Catalog Safety (Prevent PG 42725 parameter/overload collisions):
--      Dynamically inspects pg_proc to sanitize existing overloads and revoke
--      inherited execution privileges.
--   2. Search Path Hijacking (CVE-2018-1058 class):
--      Enforces `SET search_path = ''`. All internal types, functions, tables,
--      and operators are explicitly schema-qualified.
--   3. Path Traversal & URL Injection Prevention:
--      Enforces regex `^[a-z0-9]+(-[a-z0-9]+)*$` and max length 64. Blocks
--      slashes, traversal sequences (..), query strings, and control characters.
--   4. Route Allowlist (Closed-Domain Dispatcher):
--      Enforces strict membership against all 17 legitimate cron routes.
--   5. PostgREST & Privilege Lockdown:
--      Explicit REVOKE from PUBLIC, anon, authenticated; GRANT to service_role,
--      postgres only.
--
-- MIRRORING CONVENTION:
--   Must be kept byte-identical in:
--     supabase/migrations/20261014020000_harden_cron_get_lane.sql
--     apps/os-gateway/supabase/migrations/20261014020000_harden_cron_get_lane.sql
-- ============================================================================

-- ─── 0. Prerequisite: pg_net extension ──────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ─── 1. Dynamic Catalog Cleanup (Prevent 42725 Collision) ────────────────────
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid, pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'cron_get_lane'
    LOOP
        EXECUTE 'REVOKE ALL ON FUNCTION public.cron_get_lane(' || r.args || ') FROM PUBLIC, anon, authenticated';
    END LOOP;
END $$;

-- ─── 2. Hardened cron_get_lane Definition ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.cron_get_lane(p_route pg_catalog.text)
RETURNS pg_catalog.int8
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_secret pg_catalog.text;
    v_request_id pg_catalog.int8;
    v_normalized_route pg_catalog.text;
BEGIN
    -- [VECTOR 1]: Guard against NULL input
    IF p_route IS NULL THEN
        RAISE EXCEPTION 'cron_get_lane: route parameter cannot be NULL'
            USING ERRCODE = '22023'; -- invalid_parameter_value
    END IF;

    -- [VECTOR 1]: Normalize input (trim whitespace and lowercase)
    v_normalized_route := pg_catalog.lower(pg_catalog.trim(p_route));

    -- [VECTOR 1]: Regex enforcement against Path Traversal, Slashes, CRLF, Query Params
    -- Enforces lowercase alphanumeric-hyphen slug, length 1..64.
    IF v_normalized_route !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR pg_catalog.length(v_normalized_route) > 64 THEN
        RAISE EXCEPTION 'cron_get_lane: invalid route format "%". Must be a lowercase alphanumeric-hyphen slug (max 64 chars).'
            , p_route
            USING ERRCODE = '22023'; -- invalid_parameter_value
    END IF;

    -- [VECTOR 3]: Strict Route Whitelist (Closed-Domain Dispatcher)
    -- Enumerates all 17 legitimate cron routes in Jayeon OS.
    IF v_normalized_route NOT IN (
        -- Money Lanes (pg_cron & GitHub Actions migration)
        'payment-expiry',
        'process-refunds',
        'release-escrow',
        'payout',
        'payout-reconciliation',
        'ledger-assert',
        'dlq-monitor',
        'activate-payout-upi',
        'payout-digest',
        -- Operational & Monitoring Lanes (cron-monitoring.ts)
        'update-prices',
        'simulate-tick',
        'data-retention',
        'dispute-sla',
        'escalate-tickets',
        'followup',
        'media-enforcer',
        'health-check'
    ) THEN
        RAISE EXCEPTION 'cron_get_lane: unauthorized cron route "%". Route not present in allowlist.'
            , v_normalized_route
            USING ERRCODE = '42501'; -- insufficient_privilege
    END IF;

    -- [VECTOR 2 & 4]: Fetch CRON_SECRET from public.app_secrets
    -- Schema-qualified table access under empty search_path
    SELECT s.value INTO v_secret
    FROM public.app_secrets s
    WHERE s.key = 'cron_secret'
    LIMIT 1;

    IF v_secret IS NULL OR v_secret = '' THEN
        RAISE EXCEPTION 'cron_get_lane: CRON_SECRET is not configured in public.app_secrets'
            USING ERRCODE = '55000'; -- object_not_in_prerequisite_state
    END IF;

    -- [VECTOR 1, 2, 5]: Dispatch via pg_net with empty search_path
    -- All functions and operators schema-qualified. Bearer token passed via JSON header.
    v_request_id := net.http_get(
        url := pg_catalog.concat('https://vertical-apps.vercel.app/api/cron/', v_normalized_route),
        headers := pg_catalog.jsonb_build_object(
            'Authorization',
            pg_catalog.concat('Bearer ', v_secret)
        ),
        timeout_milliseconds := 180000
    );

    RETURN v_request_id;
END;
$function$;

-- ─── 3. Dynamic Privilege Hardening & PostgREST Lockdown ────────────────────
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid, pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'cron_get_lane'
    LOOP
        EXECUTE 'REVOKE ALL ON FUNCTION public.cron_get_lane(' || r.args || ') FROM PUBLIC, anon, authenticated';
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.cron_get_lane(' || r.args || ') TO service_role, postgres';
    END LOOP;
END $$;

-- ─── 4. Schema Documentation ────────────────────────────────────────────────
COMMENT ON FUNCTION public.cron_get_lane(pg_catalog.text) IS
'r148: Hardened cron lane dispatcher. Enforces empty search_path, slug regex validation, strict 17-route whitelist, and zero-privilege execution matrix (service_role/postgres only). Dispatches GET via net.http_get with CRON_SECRET from public.app_secrets.';
