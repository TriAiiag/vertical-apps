-- JAYEONE OS - PHASE 4.2.5: SOIL & INTELLIGENCE LOGS

-- 1. Intelligence Logs (Ground Truth Storage)
CREATE TABLE IF NOT EXISTS public.intelligence_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    farmer_id UUID REFERENCES auth.users(id),
    plot_id TEXT,
    images TEXT[] NOT NULL, -- Array of 4 images (3 Crop, 1 Soil)
    lat FLOAT8,
    lng FLOAT8,
    timestamp TIMESTAMPTZ DEFAULT now(),
    source_hash TEXT NOT NULL, -- GPS + Timestamp Hash for Integrity
    ai_result JSONB NOT NULL, -- Full DiseaseAnalysis output
    ai_reasoning TEXT, -- Master Surgeon CoT
    soil_focus_metrics JSONB, -- Contrast results, moisture, etc.
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE intelligence_logs;

-- Indexing for lookup
CREATE INDEX IF NOT EXISTS idx_intelligence_farmer ON public.intelligence_logs(farmer_id);
CREATE INDEX IF NOT EXISTS idx_intelligence_hash ON public.intelligence_logs(source_hash);
