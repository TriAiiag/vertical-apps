-- RECOVERED: applied SQL for remote-ledger entry 20260530070844 (ledger name: 013_webhook_events)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Jayeone OS Migration: Create Webhook Events Table (013_webhook_events.sql)

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     TEXT NOT NULL UNIQUE,
  event_type   TEXT NOT NULL,
  payload      JSONB,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index on event_id for fast duplicate check lookup
CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id ON public.webhook_events(event_id);

-- Enable RLS
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

-- Allow Service role only
DROP POLICY IF EXISTS "Service role only" ON public.webhook_events;
CREATE POLICY "Service role only" ON public.webhook_events
  TO authenticated, anon
  USING (auth.role() = 'service_role');
