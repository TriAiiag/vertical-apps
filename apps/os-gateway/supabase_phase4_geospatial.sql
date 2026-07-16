-- ==============================================================================
-- TRIAIIAG JAYEONE OS - PHASE 4.2.2: GEOSPATIAL INTEGRITY
-- ==============================================================================

-- 1. Update Harvest Logs with Geospatial Metadata
ALTER TABLE harvest_logs 
ADD COLUMN IF NOT EXISTS geospatial_metadata JSONB DEFAULT '{}'::jsonb;

-- 2. Create Disease Alerts Table with Geospatial Anchoring
CREATE TABLE IF NOT EXISTS disease_alerts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    farmer_id TEXT DEFAULT 'tenant_1_jayeone',
    disease_name TEXT NOT NULL,
    confidence DECIMAL(5,4),
    urgency TEXT,
    suggestion TEXT,
    remedy TEXT,
    geospatial_metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 3. Index for Geospatial lookups (Simulated)
CREATE INDEX IF NOT EXISTS idx_harvest_geo ON harvest_logs USING gin (geospatial_metadata);
CREATE INDEX IF NOT EXISTS idx_disease_geo ON disease_alerts USING gin (geospatial_metadata);
