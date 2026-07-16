-- Create rate_limits table for persistent throttle protection
CREATE TABLE IF NOT EXISTS public.rate_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ip TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    count INT DEFAULT 1,
    window_start TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Index for fast lookup by IP and endpoint
CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_endpoint ON public.rate_limits(ip, endpoint);

-- Enable RLS
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Rate limit inserts are only allowed via the check_rate_limit() SECURITY DEFINER function.
-- Direct REST API inserts from anon/authenticated roles are intentionally blocked to prevent DoS attacks.
-- Do NOT add a permissive INSERT policy here.
