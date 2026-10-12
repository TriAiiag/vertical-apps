-- ============================================================================
-- r128 (issue #103, option 2c): move the money-route cron lanes from GitHub
-- Actions to Supabase pg_cron + pg_net.
--
-- WHY: every money cron (payment-expiry, release-escrow, payout drain,
-- refunds, watchdogs, digest) is scheduled ONLY by
-- .github/workflows/cron-scheduler.yml, and Actions has been dead repo-wide
-- since the #53 spending limit — the money lifecycle is FROZEN in production
-- (r125 finding C2). pg_cron is proven on this project:
-- process_expired_tier2_reviews has fired every 15 minutes DB-internally for
-- months (13,343+ calls, r125 phase-0 pg_stat evidence).
--
-- WHAT THIS DOES NOT CHANGE: zero application code. Each job is a
-- fire-and-forget net.http_get to the SAME deployed route with the SAME
-- `Authorization: Bearer <CRON_SECRET>` header requireCronSecret() checks —
-- the exact GET request the Actions workflow's curl issued (GET is the
-- universal denominator: payment-expiry, process-refunds, ledger-assert and
-- activate-payout-upi export GET handlers only).
-- The routes keep their own Upstash locks (withCronLock), idempotency and
-- fail-loud semantics — a double fire is lock-protected and a no-op.
--
-- ONE-TIME OWNER SETUP (this file deliberately contains NO secret value):
--   ALTER DATABASE postgres SET app.cron_secret = '<CRON_SECRET value>';
-- The database-level GUC survives restarts and is read at execution time by
-- cron_get_lane(), so the secret never appears in cron.job command text.
-- If it is unset, every lane fails LOUD with an exception visible in
-- cron.job_run_details — a dropped heartbeat must never look like
-- "nothing to do".
--
-- VISIBILITY (stated honestly): cron.job_run_details shows the ENQUEUE, not
-- the HTTP outcome; the routes' own fail-loud responses live in Vercel logs.
-- The daily payout-digest lane is the canary — if its activity stops, the
-- lanes are stalled.
--
-- NOT MIGRATED (stated honestly):
--   * The daily 02:15 UTC GitHub watchdog that files a tracking issue on
--     escrow-release stalls — pg_cron cannot call the GitHub API. If #53 is
--     ever lifted, the workflow can be revived with CRON_SCHEDULER_ENABLED
--     for the watchdog alone (the route lanes would then double-fire safely
--     under their locks, or stay unscheduled per the rollback below).
--   * workflow_dispatch manual runs — use curl with CRON_SECRET instead.
--
-- IF THE PRODUCTION DOMAIN CHANGES: update the URL constant inside
-- cron_get_lane() (today: https://vertical-apps.vercel.app).
--
-- ROLLBACK:
--   SELECT cron.unschedule('money-fast-payment-expiry');
--   SELECT cron.unschedule('money-fast-process-refunds');
--   SELECT cron.unschedule('money-mid-release-escrow');
--   SELECT cron.unschedule('money-mid-payout-drain');
--   SELECT cron.unschedule('money-slow-payout-reconciliation');
--   SELECT cron.unschedule('money-slow-ledger-assert');
--   SELECT cron.unschedule('money-slow-dlq-monitor');
--   SELECT cron.unschedule('money-slow-activate-payout-upi');
--   SELECT cron.unschedule('money-digest-payout-digest');
--   DROP FUNCTION IF EXISTS public.cron_get_lane(TEXT);
--
-- Mirrored byte-identical in supabase/migrations/ and
-- apps/os-gateway/supabase/migrations/ (repo convention).
-- Requires extensions: pg_cron (already active for tier-2 reviews) and
-- pg_net (enable via Dashboard -> Database -> Extensions if the CREATE
-- EXTENSION below fails).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ─── 1. Lane helper: GET one cron route with the bearer secret ───────────
CREATE OR REPLACE FUNCTION public.cron_get_lane(p_route TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_secret TEXT;
    v_request_id BIGINT;
BEGIN
    v_secret := current_setting('app.cron_secret', true);
    IF v_secret IS NULL OR v_secret = '' THEN
        RAISE EXCEPTION 'app.cron_secret GUC is not set — run ALTER DATABASE postgres SET app.cron_secret = ''<CRON_SECRET>'' first (see migration header)';
    END IF;

    -- Panel-A r128 review correction: net.http_get RETURNS a scalar bigint,
    -- so it is assigned directly (a `SELECT id FROM net.http_get(...)` FROM-
    -- clause form fails with 42703 — the result column of a scalar function
    -- is named after the function, not `id`).
    v_request_id := net.http_get(
        url := 'https://vertical-apps.vercel.app/api/cron/' || p_route,
        headers := jsonb_build_object(
            'Authorization', 'Bearer ' || v_secret
        ),
        timeout_milliseconds := 180000
    );
    RETURN v_request_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cron_get_lane(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_get_lane(TEXT) TO service_role;

COMMENT ON FUNCTION public.cron_get_lane(TEXT) IS
'r128 (#103): fire-and-forget GET of one money-route cron lane with the CRON_SECRET bearer header (the same request the dead Actions scheduler issued). Reads the secret from the app.cron_secret database GUC at execution time — never stored in cron.job command text.';

-- ─── 2. Schedules (mirror of .github/workflows/cron-scheduler.yml lanes) ──
-- fast lane (*/15): payment-expiry, process-refunds
SELECT cron.schedule(
  'money-fast-payment-expiry',
  '*/15 * * * *',
  $$SELECT public.cron_get_lane('payment-expiry')$$
);
SELECT cron.schedule(
  'money-fast-process-refunds',
  '*/15 * * * *',
  $$SELECT public.cron_get_lane('process-refunds')$$
);
-- mid lane (*/30): release-escrow, payout drain
SELECT cron.schedule(
  'money-mid-release-escrow',
  '*/30 * * * *',
  $$SELECT public.cron_get_lane('release-escrow')$$
);
SELECT cron.schedule(
  'money-mid-payout-drain',
  '*/30 * * * *',
  $$SELECT public.cron_get_lane('payout')$$
);
-- slow lane (hourly): payout-reconciliation, ledger-assert, dlq-monitor, activate-payout-upi
SELECT cron.schedule(
  'money-slow-payout-reconciliation',
  '0 * * * *',
  $$SELECT public.cron_get_lane('payout-reconciliation')$$
);
SELECT cron.schedule(
  'money-slow-ledger-assert',
  '0 * * * *',
  $$SELECT public.cron_get_lane('ledger-assert')$$
);
SELECT cron.schedule(
  'money-slow-dlq-monitor',
  '0 * * * *',
  $$SELECT public.cron_get_lane('dlq-monitor')$$
);
SELECT cron.schedule(
  'money-slow-activate-payout-upi',
  '0 * * * *',
  $$SELECT public.cron_get_lane('activate-payout-upi')$$
);
-- digest lane (daily 13:00 UTC = 18:30 IST): payout-digest — the canary
SELECT cron.schedule(
  'money-digest-payout-digest',
  '0 13 * * *',
  $$SELECT public.cron_get_lane('payout-digest')$$
);
