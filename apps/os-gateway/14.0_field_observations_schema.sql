-- ─── 14.0 Field Engineering Observation Log ─────────────────────────────────
-- WHY THIS EXISTS:
--   When founders/engineers test the app in the field (remote villages, no WiFi),
--   they need to capture bugs, UX issues, and agronomic observations reliably.
--   This table stores those logs with full environmental context (GPS, weather).
--
-- HOW TO USE:
--   Add ?sim=true to the URL in any browser to activate the Field Reporter FAB.
--   All submissions (online and offline-synced) land here.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.field_observations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    note            TEXT NOT NULL,
    ui_route        TEXT,
    active_model_id TEXT,
    weather_context JSONB,
    lat             DOUBLE PRECISION,
    lng             DOUBLE PRECISION,
    severity        TEXT NOT NULL DEFAULT 'medium'
                    CHECK (severity IN ('low', 'medium', 'high', 'critical'))
);

-- Enable RLS
ALTER TABLE public.field_observations ENABLE ROW LEVEL SECURITY;

-- Engineers and service role can always read
CREATE POLICY "field_observations: Service role full access"
    ON public.field_observations FOR ALL
    USING (true)
    WITH CHECK (true);

-- Comment for engineers:
-- SELECT * FROM field_observations ORDER BY created_at DESC LIMIT 100;
-- This gives you the most recent 100 field observations sorted newest-first.
