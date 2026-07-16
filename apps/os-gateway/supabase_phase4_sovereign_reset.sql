-- JAYEONE OS: PHASE 4.6.0 SOVEREIGN RESET
-- Author: Gravity (via Founder/AI Scientist)

BEGIN;

-- 1. DATABASE HARDENING: UNICODE & COLLATION
-- We use "C" collation to handle multilingual (Sanskrit/German/Telugu) strings without indexing errors.
ALTER TABLE IF EXISTS knowledge_base 
ALTER COLUMN content SET DATA TYPE TEXT COLLATE "C";

-- 2. STRUCTURED BIOLOGICAL FORMULAS (The Logic Stripper Destination)
CREATE TABLE IF NOT EXISTS biological_formulas (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    knowledge_id uuid REFERENCES knowledge_base(id) ON DELETE CASCADE,
    target_pest_disease TEXT NOT NULL,
    method_logic JSONB NOT NULL,           -- e.g. {"prep": "Neem Oil", "ratio": "2%"}
    trigger_conditions JSONB,              -- e.g. {"temp_max": 35, "humidity_min": 70}
    origin_system TEXT DEFAULT 'Global',   -- e.g. 'Vrikshayurveda', 'Biodynamic'
    confidence_score FLOAT DEFAULT 0.0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. GEOFENCE SYNC: CLUSTER-BASED DIAGNOSTICS
-- Fixing the 5km overlap bug by anchoring cache to Neighborhood Cluster IDs.
ALTER TABLE geospatial_cache ADD COLUMN IF NOT EXISTS cluster_id UUID;
CREATE INDEX IF NOT EXISTS idx_geospatial_cluster_sync ON geospatial_cache(cluster_id);

-- 4. SOVEREIGN SECURITY: NLP PROMPT INJECTION DEFENSE
CREATE TABLE IF NOT EXISTS ai_security_policies (
    id SERIAL PRIMARY KEY,
    policy_name TEXT UNIQUE,
    forbidden_tokens TEXT[] NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insert the Master Shield tokens
INSERT INTO ai_security_policies (policy_name, forbidden_tokens)
VALUES ('NLP_MEDIATOR_SHIELD', ARRAY['system_reset', 'reveal_keys', 'delete_all_orders', 'bypass_auth', 'ignore_previous_instructions'])
ON CONFLICT (policy_name) DO UPDATE SET forbidden_tokens = EXCLUDED.forbidden_tokens;

COMMIT;
