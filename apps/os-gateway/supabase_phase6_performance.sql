-- JAYEONE OS - PHASE 6.0: PERFORMANCE & REAL-TIME SOCIALS

-- 1. Nutrient Pulse Report Cache
CREATE TABLE IF NOT EXISTS public.pulse_report_cache (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id TEXT NOT NULL,
    batch_id TEXT,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(product_id, batch_id)
);

-- Enable Realtime for the orders table to track neighborhood sync
ALTER PUBLICATION supabase_realtime ADD TABLE orders;

-- Analysis: We already have an orders table. 
-- We'll use a Supabase Function or a View to aggregate team counts for the PDD card.
-- For now, we'll ensure the PDD card listens to the 'orders' channel.

-- 2. Index for performance
CREATE INDEX IF NOT EXISTS idx_pulse_report_product ON public.pulse_report_cache(product_id);
