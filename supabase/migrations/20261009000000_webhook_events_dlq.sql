-- R5: webhook_events exists on live but missing from repo migrations
CREATE TABLE IF NOT EXISTS public.webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    provider TEXT NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- R4: webhook_dead_letter is completely phantom (doesn't exist on live or repo)
CREATE TABLE IF NOT EXISTS public.webhook_dead_letter (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    provider TEXT NOT NULL,
    payload JSONB NOT NULL,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add indexes
CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id ON public.webhook_events (event_id);
CREATE INDEX IF NOT EXISTS idx_webhook_dead_letter_event_id ON public.webhook_dead_letter (event_id);

-- P0 Security Fix: Enable RLS and revoke REST API access
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_dead_letter ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_events FROM anon, authenticated;
REVOKE ALL ON public.webhook_dead_letter FROM anon, authenticated;
