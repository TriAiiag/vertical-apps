-- Phase 6.4: Sovereign OS Unified Architecture - The Jayeone Intelligence Vault

-- This table acts as the 'Unified Brain' for both the Farmer (diagnostics) and Customer (marketing story).
CREATE TABLE IF NOT EXISTS jayeone_intelligence_vault (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    farmer_id UUID REFERENCES users(id),
    plot_id TEXT NOT NULL,
    tile_coord_x INTEGER NOT NULL,
    tile_coord_y INTEGER NOT NULL,
    
    -- Base Data
    event_timestamp TIMESTAMPTZ DEFAULT NOW(),
    event_type TEXT CHECK (event_type IN ('DISEASE_DETECTED', 'TREATMENT_APPLIED', 'WEATHER_TRAUMA', 'HARVEST_READY')),
    
    -- Farmer-Side Diagnostic Data (What happened and how to fix it)
    diagnostic_raw_condition TEXT, -- e.g. "Early Blight Spores"
    diagnostic_vrikshayurveda_remedy TEXT, -- e.g. "Sour Buttermilk Spray"
    is_resolved BOOLEAN DEFAULT false,
    resolution_timestamp TIMESTAMPTZ,
    
    -- Customer-Side Story Data (The Resilience Score)
    resilience_score_delta NUMERIC DEFAULT 0.0, -- e.g. +20.5% (Because it survived organically)
    customer_facing_story TEXT -- The NLP Output generated for the PDD Card
);

-- Index for fast queries on the storefront
CREATE INDEX idx_intel_vault_plot ON jayeone_intelligence_vault(plot_id);
CREATE INDEX idx_intel_vault_resolved ON jayeone_intelligence_vault(is_resolved);

-- Agent-Engine: ASUS TUF Hardware Heartbeat Log
CREATE TABLE IF NOT EXISTS asus_tuf_hardware_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    node_id TEXT NOT NULL,
    status TEXT CHECK (status IN ('ONLINE', 'OFFLINE', 'THERMAL_THROTTLING', 'SYNCING')),
    cpu_temp NUMERIC,
    last_ping TIMESTAMPTZ DEFAULT NOW()
);
