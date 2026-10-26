-- 20261024000002_notification_failures.sql
-- Table tracking failed outbound notification attempts across channels (WhatsApp, SMS, FCM)

CREATE TABLE IF NOT EXISTS public.notification_failures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    channel TEXT NOT NULL,
    payload_digest TEXT,
    reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_notification_failures_order_id ON public.notification_failures(order_id);
CREATE INDEX IF NOT EXISTS idx_notification_failures_channel ON public.notification_failures(channel);
CREATE INDEX IF NOT EXISTS idx_notification_failures_unresolved ON public.notification_failures(created_at) WHERE resolved_at IS NULL;

ALTER TABLE public.notification_failures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role manages notification failures" ON public.notification_failures;
CREATE POLICY "Service role manages notification failures"
    ON public.notification_failures
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated admins read notification failures" ON public.notification_failures;
CREATE POLICY "Authenticated admins read notification failures"
    ON public.notification_failures
    FOR SELECT
    TO authenticated
    USING (true);
