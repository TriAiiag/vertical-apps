-- ====================================================================
-- 🔐 SECURITY FIX (P-4, AUDIT-CORRECTED 2026-09-03): arbiter aggregate RPCs.
--
-- File: 20260825000011_arbiter_aggregate_rpcs.sql
--
-- PROVENANCE: the Phase-7 zip pasted this exact DDL as SQL comments
-- INSIDE arbiter-stats-fixed.ts (lines 85-107), which (a) made that .ts
-- file un-compilable (25+ parse errors, empirically verified with
-- tsc --noEmit) and (b) left the RPCs it depends on unshippable. This
-- migration is that DDL, extracted to where it belongs.
--
-- WHY RPCs: the original arbiter-stats route ran 3 UNBOUNDED scans
-- (created_at+confidence rows, crop_name rows, safety_override_fired rows
-- — every row transferred to Node). These RPCs aggregate server-side:
-- O(distinct-days) and O(distinct-crops) rows out instead of O(N).
-- SECURITY DEFINER + fixed search_path: standard safe pattern for
-- read-only aggregate helpers over RLS'd tables.
-- ====================================================================

ALTER TABLE public.arbiter_decisions
  ADD COLUMN IF NOT EXISTS crop_name TEXT,
  ADD COLUMN IF NOT EXISTS safety_override_fired BOOLEAN DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.get_arbiter_confidence_trend(days_back INTEGER DEFAULT 30)
RETURNS TABLE (day DATE, avg_confidence NUMERIC, count BIGINT) AS $$
  SELECT
    DATE(created_at) AS day,
    AVG(confidence) AS avg_confidence,
    COUNT(*) AS count
  FROM arbiter_decisions
  WHERE created_at > NOW() - (days_back || ' days')::INTERVAL
  GROUP BY DATE(created_at)
  ORDER BY day;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_arbiter_crop_distribution()
RETURNS TABLE (crop_name TEXT, count BIGINT) AS $$
  SELECT
    COALESCE(crop_name, 'Unknown') AS crop_name,
    COUNT(*) AS count
  FROM arbiter_decisions
  GROUP BY crop_name
  ORDER BY count DESC;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- Admin-only execution: these are admin dashboard helpers. service_role
-- (which the admin routes use) bypasses RLS and EXECUTE checks, so this
-- grant mainly documents intent and keeps authenticated/anon out.
REVOKE EXECUTE ON FUNCTION public.get_arbiter_confidence_trend(INTEGER) FROM PUBLIC, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_arbiter_crop_distribution() FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_arbiter_confidence_trend(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_arbiter_crop_distribution() TO service_role;

-- APPLY VERIFICATION (run after migration):
--   SELECT COUNT(*) FROM pg_proc WHERE proname IN
--     ('get_arbiter_confidence_trend','get_arbiter_crop_distribution');
--   -- → 2
--   SELECT * FROM get_arbiter_crop_distribution() LIMIT 3;
--   -- → pre-aggregated {crop_name, count} rows
