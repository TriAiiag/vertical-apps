-- ====================================================================
-- 🔐 SECURITY FIX (O-2): cron_runs table — durable observability for crons.
--
-- File: 20260825000009_cron_runs.sql
--
-- PROBLEM:
--   13 cron routes currently return HTTP 200 even when they fail:
--     - dlq-monitor:        returns apiSuccess({ status: "ERROR", ... }) → 200
--     - activate-payout-upi: returns NextResponse.json({ skipped: true }) → 200
--     - payout:              returns apiSuccess({ status: "ERROR" }) → 200
--     - process-refunds:     returns apiSuccess({}) even when Razorpay throws → 200
--     - ... + 9 more with the same anti-pattern
--   Vercel's cron monitor + Sentry's cron integration both key off HTTP status,
--   so they think every cron is healthy. Real failures vanish silently.
--   Only 1 of the 13 crons (data-retention) calls Sentry.captureException.
--
-- SOLUTION:
--   1. This migration creates a `cron_runs` table that records EVERY cron
--      execution: start, end, status, error message, rows affected.
--   2. `apps/os-gateway/src/lib/cron-monitoring.ts` exports `withCronMonitoring()`
--      — a wrapper that handlers opt into. The wrapper:
--        - INSERTs a 'running' row at start
--        - UPDATEs to 'success' | 'failed' | 'partial' at end
--        - Captures errors to Sentry (closes the Sentry gap)
--        - Returns HTTP 500 on failure (closes the 200-on-failure gap)
--   3. Each of the 13 cron routes wraps its handler in `withCronMonitoring(...)`.
--      No business-logic changes required.
--
-- RLS POLICY:
--   Only the service_role (server-side cron routes) can write.
--   Authenticated admins can read for the ops dashboard.
--   Anonymous users get nothing.
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.cron_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cron_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed', 'partial')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  error_message TEXT,
  rows_affected INTEGER,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- Hot path: "show me the last 50 runs of cron X" — used by ops dashboard.
CREATE INDEX IF NOT EXISTS idx_cron_runs_name_started
ON public.cron_runs (cron_name, started_at DESC);

-- Cold path: "show me every failed cron in the last 24h" — used by Sentry backstop.
CREATE INDEX IF NOT EXISTS idx_cron_runs_status_started
ON public.cron_runs (status, started_at DESC)
WHERE status IN ('failed', 'partial');

-- --------------------------------------------------------------------
-- Row Level Security
-- --------------------------------------------------------------------
ALTER TABLE public.cron_runs ENABLE ROW LEVEL SECURITY;

-- service_role (server cron routes): full access — INSERT + UPDATE + SELECT.
DROP POLICY IF EXISTS "service_role_all_cron_runs" ON public.cron_runs;
CREATE POLICY "service_role_all_cron_runs"
ON public.cron_runs
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

-- authenticated admins: read-only (for the ops dashboard).
DROP POLICY IF EXISTS "admin_reads_cron_runs" ON public.cron_runs;
CREATE POLICY "admin_reads_cron_runs"
ON public.cron_runs
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE
      p.id = auth.uid()
      AND p.role IN ('admin', 'reviewer')
  )
);

-- anon: nothing.
DROP POLICY IF EXISTS "anon_nothing_cron_runs" ON public.cron_runs;
CREATE POLICY "anon_nothing_cron_runs"
ON public.cron_runs
FOR SELECT
TO anon
USING (false);

-- --------------------------------------------------------------------
-- Retention: keep 90 days, then auto-purge. Crons run every ~5 min,
-- so 90 days = ~26k rows per cron, ~340k rows for all 13 crons.
-- The ops dashboard only renders the last 7 days anyway.
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_old_cron_runs()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.cron_runs
    WHERE started_at < NOW() - INTERVAL '90 days';
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.purge_old_cron_runs() TO service_role;
