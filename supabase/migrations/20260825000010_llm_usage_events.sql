-- ====================================================================
-- 🔐 SECURITY FIX (MK-3): llm_usage_events table.
--
-- File: 20260825000010_llm_usage_events.sql
--
-- PROBLEM:
--   llm_usage_events is referenced by the TriAiiag developer dashboard
--   (apps/triaiiag-web/src/app/dashboard/page.tsx) to SUM(tokens_used)
--   for the free-tier quota progress bar, but has no table-creation DDL
--   anywhere in the repo — every dashboard load 404s on the table.
--
--   (Historical note: the original Phase-7 zip ALSO created api_keys here,
--   with a conflicting schema — SHA-256/revoked-boolean vs the bcrypt/
--   revoked_at design that PR #24 already landed as 20260825000002, with
--   matching routes. Round-13 integration gates flagged the duplicate;
--   the stale api_keys section is REMOVED — 20260825000002 is the single
--   authoritative api_keys DDL. Only the llm_usage_events half ships.)
--
-- STRATEGY:
--   Idempotent table creation (IF NOT EXISTS) + idempotent policies
--   (DROP IF EXISTS first). Safe to re-run on every deploy.
--
-- ====================================================================

-- --------------------------------------------------------------------
-- 1. llm_usage_events — per-call LLM token + cost telemetry
-- --------------------------------------------------------------------

-- r241 repair: prod carries an OFF-BOOK llm_usage_events (tenant_id, agent_name,
-- model_used, prompt_tokens, completion_tokens, cost_usd, run_id, latency_ms,
-- redacted_pii_fields — 0 rows, 0 policies, no view/function dependents) that
-- contradicts BOTH this migration and the repo's own writer
-- (apps/os-gateway/src/lib/observability/llm-usage.ts inserts model/input_tokens/
-- output_tokens/user_id/cost_in_paise/request_id). Converge to the repo contract:
-- drop the empty off-book twin so the canonical CREATE below wins. Guarded so a
-- non-empty unexpected table halts the migration for human reconciliation
-- instead of silently destroying data.
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables
               WHERE table_schema = 'public' AND table_name = 'llm_usage_events')
       AND EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'llm_usage_events'
                     AND column_name = 'tenant_id')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'llm_usage_events'
                         AND column_name = 'user_id') THEN
        IF (SELECT count(*) FROM public.llm_usage_events) = 0 THEN
            DROP TABLE public.llm_usage_events;
        ELSE
            RAISE EXCEPTION 'llm_usage_events: off-book tenant-shaped table is not empty — manual reconciliation required';
        END IF;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.llm_usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users (id) ON DELETE CASCADE,
  model TEXT NOT NULL,                       -- e.g. 'gpt-4o-mini'
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  -- 🔐 MK-3 backward compat: dashboard reads .select('tokens_used').
  -- Generated column = input + output, so the dashboard's SUM(tokens_used)
  -- keeps working without code changes AND we keep the granular split
  -- for per-model billing analytics.
  tokens_used INTEGER GENERATED ALWAYS AS (input_tokens + output_tokens) STORED,
  cost_in_paise INTEGER NOT NULL DEFAULT 0 CHECK (cost_in_paise >= 0),
  request_id TEXT,                                       -- for tracing
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Hot path: dashboard "sum my tokens for this month" query.
CREATE INDEX IF NOT EXISTS idx_llm_usage_user_date
ON public.llm_usage_events (user_id, created_at DESC);

-- Hot path: billing "what did we spend on model X yesterday" query.
CREATE INDEX IF NOT EXISTS idx_llm_usage_model_date
ON public.llm_usage_events (model, created_at DESC);

ALTER TABLE public.llm_usage_events ENABLE ROW LEVEL SECURITY;

-- Owners can read their own usage (dashboard quota bar).
DROP POLICY IF EXISTS "owner_reads_llm_usage" ON public.llm_usage_events;
CREATE POLICY "owner_reads_llm_usage"
ON public.llm_usage_events
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- Only the service_role (server-side LLM gateway) can INSERT usage events.
-- This prevents a malicious client from under-reporting their own usage
-- to bypass the 500k-token free-tier cap.
DROP POLICY IF EXISTS "service_role_all_llm_usage" ON public.llm_usage_events;
CREATE POLICY "service_role_all_llm_usage"
ON public.llm_usage_events
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

-- --------------------------------------------------------------------
-- 2. Monthly usage rollup view — saves the dashboard a full scan.
-- --------------------------------------------------------------------
-- The dashboard currently does:
--     .from('llm_usage_events').select('tokens_used').eq('user_id', user.id)
--   followed by client-side reduce. At 10k events per user per month
--   that's ~1 MB JSON over the wire per dashboard load. This view
--   pre-aggregates server-side; the dashboard can switch to:
--     .from('llm_usage_monthly').select('month, tokens_used, cost_in_paise')
--     .eq('user_id', user.id).order('month', { ascending: false })
--   when convenient. (Backward compat: old query still works because
--   tokens_used is a generated column on the base table.)

CREATE OR REPLACE VIEW public.llm_usage_monthly
WITH (security_invoker = true)
AS
SELECT
  user_id,
  DATE_TRUNC('month', created_at) AS month,
  SUM(tokens_used) AS tokens_used,
  SUM(input_tokens) AS input_tokens,
  SUM(output_tokens) AS output_tokens,
  SUM(cost_in_paise) AS cost_in_paise,
  COUNT(*) AS request_count
FROM public.llm_usage_events
GROUP BY user_id, DATE_TRUNC('month', created_at);

ALTER TABLE public.llm_usage_monthly OWNER TO postgres;
GRANT SELECT ON public.llm_usage_monthly TO authenticated, service_role;

-- --------------------------------------------------------------------
-- 4. Free-tier cap trigger — soft block at 500k tokens/month.
-- --------------------------------------------------------------------
-- The dashboard hardcodes 500000 as the free-tier limit. Enforce it
-- server-side too so a malicious client can't bypass the dashboard
-- UI by calling the LLM gateway directly. The trigger raises a
-- custom error (U0003) that the gateway can map to a 429.
--
-- NOTE: This is a DEFENSE-IN-DEPTH check. The primary enforcement
-- should be at the gateway layer (rate-limit middleware). The trigger
-- is the last line of defense if the gateway is misconfigured.

CREATE OR REPLACE FUNCTION public.enforce_llm_free_tier_cap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    month_start TIMESTAMPTZ;
    month_total INTEGER;
    free_tier_cap INTEGER := 500000;
BEGIN
    -- Only enforce for non-service-role users (service_role bypasses RLS,
    -- so this trigger is the only check). We detect "is this a real user"
    -- by checking NEW.user_id IS NOT NULL.
    IF NEW.user_id IS NULL THEN
        RETURN NEW;  -- system-level event, no cap.
    END IF;

    month_start := DATE_TRUNC('month', NOW());
    SELECT COALESCE(SUM(tokens_used), 0) INTO month_total
    FROM public.llm_usage_events
    WHERE user_id = NEW.user_id
      AND created_at >= month_start;

    IF month_total + (NEW.input_tokens + NEW.output_tokens) > free_tier_cap THEN
        RAISE EXCEPTION 'Free-tier cap exceeded: % tokens used this month (limit %)',
            month_total, free_tier_cap
            USING ERRCODE = 'U0003';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_llm_usage_free_tier_cap ON public.llm_usage_events;
CREATE TRIGGER trg_llm_usage_free_tier_cap
BEFORE INSERT ON public.llm_usage_events
FOR EACH ROW
EXECUTE FUNCTION public.enforce_llm_free_tier_cap();

GRANT EXECUTE ON FUNCTION public.enforce_llm_free_tier_cap() TO service_role;

-- --------------------------------------------------------------------
-- 5. Retention: keep 12 months of usage events for billing audit.
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_old_llm_usage_events()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.llm_usage_events
    WHERE created_at < NOW() - INTERVAL '12 months'
      AND user_id IS NOT NULL;  -- never purge system-level events
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.purge_old_llm_usage_events() TO service_role;

-- ====================================================================
-- APPLY VERIFICATION (run after migration):
--
--   SELECT EXISTS (SELECT 1 FROM information_schema.tables
--                  WHERE table_schema = 'public' AND table_name = 'llm_usage_events');
--   -- → t
--
--   SELECT column_name, data_type FROM information_schema.columns
--   WHERE table_name = 'llm_usage_events' AND column_name = 'tokens_used';
--   -- → tokens_used | integer
--
--   SELECT policyname, cmd, roles::text FROM pg_policies
--   WHERE tablename = 'llm_usage_events';
--   -- → 2 policies (owner_reads_llm_usage, service_role_all_llm_usage)
-- ====================================================================
