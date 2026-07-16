-- ═══════════════════════════════════════════════════════════════════════
-- JAYEONE OS: Intelligence Vault Migration
-- Creates the intelligence_vault table for persistent AI knowledge storage.
-- Every Gemini/Claude/Groq interaction is stored here for:
--   1. Training data export (gold_label = true records)
--   2. Farmer-specific query history (farmer_id + gps_cluster)
--   3. Model performance tracking (tier column)
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.intelligence_vault (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain          TEXT NOT NULL CHECK (domain IN ('crop', 'health', 'logistics', 'companion')),
    prompt          TEXT NOT NULL,
    response        TEXT NOT NULL,
    confidence      NUMERIC(5, 2) DEFAULT 0,
    model_used      TEXT NOT NULL DEFAULT 'unknown',
    tier            SMALLINT NOT NULL DEFAULT 1 CHECK (tier BETWEEN 1 AND 4),
    is_recall       BOOLEAN NOT NULL DEFAULT FALSE,
    gold_label      BOOLEAN NOT NULL DEFAULT FALSE,   -- manually confirmed by farmer
    farmer_id       UUID REFERENCES public.customers(id) ON DELETE SET NULL,
    gps_cluster     TEXT,       -- "lat:14.23,lng:77.64" — for regional KB grouping
    language        TEXT,       -- BCP-47 code e.g. "te-IN", "sw-KE"
    crop_name       TEXT,
    soil_type       TEXT,
    is_high_priority BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast lookups by the key query patterns
CREATE INDEX IF NOT EXISTS idx_vault_farmer_id    ON public.intelligence_vault (farmer_id);
CREATE INDEX IF NOT EXISTS idx_vault_gps_cluster  ON public.intelligence_vault (gps_cluster);
CREATE INDEX IF NOT EXISTS idx_vault_gold_label   ON public.intelligence_vault (gold_label) WHERE gold_label = TRUE;
CREATE INDEX IF NOT EXISTS idx_vault_tier         ON public.intelligence_vault (tier);
CREATE INDEX IF NOT EXISTS idx_vault_created_at   ON public.intelligence_vault (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vault_language     ON public.intelligence_vault (language);

-- Enable Row Level Security
ALTER TABLE public.intelligence_vault ENABLE ROW LEVEL SECURITY;

-- Service role can write (server-side API routes)
CREATE POLICY "service_role_insert" ON public.intelligence_vault
    FOR INSERT TO service_role WITH CHECK (TRUE);

-- Service role can read all
CREATE POLICY "service_role_select" ON public.intelligence_vault
    FOR SELECT TO service_role USING (TRUE);

-- Anon role can read own records (for local cache sync)
CREATE POLICY "anon_read_own" ON public.intelligence_vault
    FOR SELECT TO anon
    USING (farmer_id IS NULL); -- only read unlinked records without auth

-- ─── Helper view: Export gold-label records for training data ─────────────────
CREATE OR REPLACE VIEW public.training_export AS
SELECT
    id,
    domain,
    prompt,
    response,
    confidence,
    model_used,
    language,
    crop_name,
    gps_cluster,
    created_at
FROM public.intelligence_vault
WHERE gold_label = TRUE
ORDER BY created_at DESC;

-- ─── Comment ─────────────────────────────────────────────────────────────────
COMMENT ON TABLE public.intelligence_vault IS
    'Sovereign AI knowledge vault. Stores all AI interactions across Gemini/Claude/Groq/LocalWisdom tiers.'
    ' Gold-label records feed the student model distillation pipeline.'
    ' Query by farmer_id + language for personalized knowledge retrieval.';
