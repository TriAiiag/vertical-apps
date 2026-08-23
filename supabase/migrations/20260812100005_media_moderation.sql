-- 20260812100005_media_moderation.sql
-- Adds moderation fields to harvest_logs for S4-C

CREATE TABLE IF NOT EXISTS public.harvest_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id) ON DELETE CASCADE,
    crop_name TEXT,
    quantity NUMERIC,
    harvest_date DATE DEFAULT CURRENT_DATE,
    media_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.harvest_logs
    ADD COLUMN IF NOT EXISTS moderation_status TEXT DEFAULT 'PENDING' CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    ADD COLUMN IF NOT EXISTS moderation_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_harvest_logs_moderation_status
    ON public.harvest_logs (moderation_status)
    WHERE moderation_status = 'PENDING';
