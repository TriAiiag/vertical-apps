-- JAYEONE OS - PHASE 4.2.6: GUARDIAN'S RHYTHM

-- 1. Sovereign Rhythm Tracking (Lifecycle & Grace Vault)
CREATE TABLE IF NOT EXISTS public.sovereign_rhythm (
    batch_id TEXT PRIMARY KEY,
    farmer_id UUID REFERENCES auth.users(id),
    crop_species TEXT NOT NULL,
    current_streak_days INTEGER DEFAULT 0,
    total_crop_days INTEGER NOT NULL,
    grace_count INTEGER DEFAULT 3, -- 3-Strike Grace Vault
    last_purity_scan_at TIMESTAMPTZ DEFAULT now(),
    rhythm_status TEXT DEFAULT 'ACTIVE', -- ACTIVE, BROKEN, COMPLETED_SUPREME, COMPLETED_HERITAGE
    stamina_score INTEGER DEFAULT 100,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable Realtime for Dashboard Updates
ALTER PUBLICATION supabase_realtime ADD TABLE sovereign_rhythm;

-- Indexing for fast batch lookups
CREATE INDEX IF NOT EXISTS idx_rhythm_farmer ON public.sovereign_rhythm(farmer_id);
CREATE INDEX IF NOT EXISTS idx_rhythm_status ON public.sovereign_rhythm(rhythm_status);

-- We could add an automated CRON or pg_cron here, but for now
-- we will enforce the 48-hour check via the Node application layer
-- whenever the farmer opens the app or background sync runs.
