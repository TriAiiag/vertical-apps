-- RECOVERED: applied SQL for remote-ledger entry 20260530094857 (ledger name: 014_fix_webhook_events_schema)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Jayeone OS Migration: Fix Webhook Events Schema (014_fix_webhook_events_schema.sql)

-- 1. Drop the old 2-column webhook_events table if it exists
DROP TABLE IF EXISTS public.webhook_events CASCADE;

-- 2. Re-create the webhook_events table with the full schema from v013
CREATE TABLE public.webhook_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     TEXT NOT NULL UNIQUE,
  event_type   TEXT NOT NULL,
  payload      JSONB,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Create index on event_id for fast lookup
CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id ON public.webhook_events(event_id);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

-- 5. Define access policies (Service role only)
DROP POLICY IF EXISTS "Service role only" ON public.webhook_events;
CREATE POLICY "Service role only" ON public.webhook_events
  TO authenticated, anon
  USING (auth.role() = 'service_role');
