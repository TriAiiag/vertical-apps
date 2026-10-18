-- ==============================================================================
-- JAYEON OS — MIGRATION: W1 advisory (r164 §7) — search_analytics wiring
-- Migration: 20261017000002_search_analytics.sql
-- ==============================================================================
-- Mandate (Chair Z r164, registered advisory promoted to r165 scope):
--   "wire search_analytics now — Stage 3 cannot retrofit history it never
--    logged." Every day the search path runs without logging is permanently
--   lost training signal for the future ranking system (Stage-2 composite
--    redesign, Stage-3 ML ranking, zero-result query mining).
--
--   Privacy posture (DPDP Act 2023): the table stores NO IP, NO user id,
--   NO session identifier — only the raw query text, mode, category facet,
--   result count, and which search path served it. Query text is what the
--   customer voluntarily typed into a public search box; it is the minimum
--   viable signal for relevance work.
--
--   Access posture: RLS ENABLED with zero policies — anon/authenticated get
--   nothing (no SELECT either); only the service_role (gateway admin client,
--   which bypasses RLS) can INSERT (route fire-and-forget) and SELECT
--   (future admin dashboards). Writes happen exclusively server-side.
-- ==============================================================================

-- ─── 1. Table ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.search_analytics (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    query_text    TEXT,
    mode          TEXT NOT NULL CHECK (mode IN ('search')),
    category      TEXT,
    result_count  INT  NOT NULL DEFAULT 0,
    search_path   TEXT NOT NULL CHECK (search_path IN ('rpc', 'fallback', 'none'))
);

-- ─── 2. Retention-friendly index: time-ordered sweeps for Stage-3 aggregation ─
CREATE INDEX IF NOT EXISTS idx_search_analytics_created_at
    ON public.search_analytics (created_at DESC);

-- Query-frequency index for zero-result mining / term clustering.
CREATE INDEX IF NOT EXISTS idx_search_analytics_query_text
    ON public.search_analytics (query_text text_pattern_ops);

-- ─── 3. Lockdown: RLS on, zero policies, explicit REVOKEs ───────────────────
ALTER TABLE public.search_analytics ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.search_analytics FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.search_analytics TO service_role;

COMMENT ON TABLE public.search_analytics IS
'W1 r164 advisory: search-path telemetry for future ranking stages. No PII (no ip/user/session); RLS enabled with zero policies — service_role only.';
