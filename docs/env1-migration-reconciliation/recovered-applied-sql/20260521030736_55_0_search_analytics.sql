-- RECOVERED: applied SQL for remote-ledger entry 20260521030736 (ledger name: 55_0_search_analytics)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Jayeone OS: Search Analytics for Demand Telemetry (v55.0)
-- Description: Creates a high-performance search analytics log table to capture customer search intents and feed real-time demand telemetry into the predictive pricing engine.

CREATE TABLE IF NOT EXISTS public.search_analytics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query_text TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Optimize search analytics by timestamp index for rapid telemetry aggregation
CREATE INDEX IF NOT EXISTS idx_search_analytics_created ON public.search_analytics(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_search_analytics_query ON public.search_analytics(query_text);
