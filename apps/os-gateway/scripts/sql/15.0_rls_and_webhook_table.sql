-- Jayeone OS: Data Security & RLS Hardening (IDEMPOTENT VERSION)
-- Migration to enable RLS and create webhook idempotency table

-- 1. Create processed_webhooks table
CREATE TABLE IF NOT EXISTS public.processed_webhooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    razorpay_event_id TEXT UNIQUE NOT NULL,
    event_name TEXT NOT NULL,
    processed_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS on processed_webhooks
ALTER TABLE public.processed_webhooks ENABLE ROW LEVEL SECURITY;

-- 🛡️ Fix: Drop policy if it exists before creating it
DROP POLICY IF EXISTS "deny_all_public_webhooks" ON public.processed_webhooks;
CREATE POLICY "deny_all_public_webhooks"
ON public.processed_webhooks FOR ALL TO anon USING (false);

CREATE INDEX IF NOT EXISTS idx_processed_webhooks_event_id 
ON public.processed_webhooks(razorpay_event_id);

-- 2. system_logs: Only service role can read/write (Public/Anon denied)
ALTER TABLE public.system_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_all_public_system_logs" ON public.system_logs;
CREATE POLICY "deny_all_public_system_logs"
ON public.system_logs FOR ALL TO anon, authenticated USING (false);

-- 3. orders: Enable RLS
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_anon_orders" ON public.orders;
CREATE POLICY "deny_anon_orders"
ON public.orders FOR ALL TO anon USING (false);

-- 4. arbiter_decisions: Enable RLS
ALTER TABLE public.arbiter_decisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_anon_arbiter" ON public.arbiter_decisions;
CREATE POLICY "deny_anon_arbiter"
ON public.arbiter_decisions FOR ALL TO anon USING (false);
