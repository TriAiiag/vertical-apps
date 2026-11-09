-- RECOVERED: applied SQL for remote-ledger entry 20260526022319 (ledger name: 008_notary_rag_tier_system)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- ============================================================
-- Migration 008: Notary + RAG + Tier System + Notifications
-- JayeoneOS Master Specification v3.2
-- ============================================================

CREATE EXTENSION IF NOT EXISTS vector;

-- Enable vault schema if available
CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";

-- Enable pg_cron in pg_catalog (Sprint 3, Task 9)
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

-- ============================================================
-- 1. CROP PROFILES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.crop_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    common_name TEXT NOT NULL UNIQUE,
    botanical_name TEXT,
    region TEXT DEFAULT 'Narpala, AP',
    growth_stage_range TEXT[],
    added_by UUID REFERENCES auth.users(id),
    verified_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT timezone('utc', now())
);

INSERT INTO public.crop_profiles (common_name, botanical_name, region, growth_stage_range) VALUES
    ('moringa', 'Moringa oleifera', 'Narpala, AP', '{"vegetative","flowering","fruiting"}'),
    ('karela', 'Momordica charantia', 'Narpala, AP', '{"vegetative","flowering","fruiting","harvesting"}'),
    ('cluster_beans', 'Cyamopsis tetragonoloba', 'Narpala, AP', '{"vegetative","flowering","harvesting"}')
ON CONFLICT (common_name) DO NOTHING;

-- ============================================================
-- 2. REVIEW QUEUE (Tier 2 SLA)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.review_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id UUID NOT NULL,
    farmer_id UUID NOT NULL,
    crop_type TEXT NOT NULL,
    confidence_score NUMERIC(5,2) NOT NULL,
    tier INT DEFAULT 2,
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'ESCALATED_TIER_3')),
    created_at TIMESTAMPTZ DEFAULT timezone('utc', now()),
    expires_at TIMESTAMPTZ NOT NULL,
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES auth.users(id)
);

CREATE INDEX IF NOT EXISTS idx_review_queue_pending_expiry
    ON public.review_queue(status, expires_at);

-- SLA Escalation function
CREATE OR REPLACE FUNCTION public.process_expired_tier2_reviews()
RETURNS VOID AS $$
BEGIN
    UPDATE public.review_queue
    SET status = 'ESCALATED_TIER_3',
        reviewed_at = timezone('utc', now())
    WHERE status = 'PENDING'
      AND expires_at <= timezone('utc', now());
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Batch-hold trigger (Bug 4 fix)
CREATE OR REPLACE FUNCTION hold_batch_on_tier3_escalation()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status = 'ESCALATED_TIER_3'
       AND OLD.status = 'PENDING' THEN
        -- Deactivate the product listing via the existing is_active column
        UPDATE products
        SET is_active = false
        WHERE last_decision_id = (
            SELECT id FROM arbiter_decisions
            WHERE scan_id = NEW.scan_id
            LIMIT 1
        ) OR (farmer_id = NEW.farmer_id AND name = NEW.crop_type);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_hold_batch_on_escalation
    AFTER UPDATE ON review_queue
    FOR EACH ROW
    EXECUTE FUNCTION hold_batch_on_tier3_escalation();

-- ============================================================
-- 3. SCAN NOTARY LOG (Cryptographic Provenance)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.scan_notary_log (
    scan_id UUID PRIMARY KEY,
    verdict_hash CHAR(64) NOT NULL,
    signature TEXT NOT NULL,
    key_version TEXT NOT NULL,
    notarised_at TIMESTAMPTZ DEFAULT timezone('utc', now())
);

ALTER TABLE public.scan_notary_log ENABLE ROW LEVEL SECURITY;

-- Bug 1 fix: Only service_role (gateway) can INSERT
CREATE POLICY notary_service_only ON public.scan_notary_log
    FOR INSERT
    TO service_role
    WITH CHECK (true);

-- Public read for QR verification
CREATE POLICY notary_public_read ON public.scan_notary_log
    FOR SELECT USING (true);

-- ============================================================
-- 4. KNOWLEDGE CHUNKS (RAG Vector Store)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source TEXT NOT NULL,
    crop_name TEXT,
    content TEXT NOT NULL,
    embedding VECTOR(3072),
    language TEXT DEFAULT 'en',
    created_at TIMESTAMPTZ DEFAULT timezone('utc', now())
);

-- HNSW index is skipped because vector dimension (3072) exceeds the 2000 dimension limit on the standard VECTOR type.
-- Since the knowledge base is small, sequential scan is extremely fast and 100% accurate.

-- Full-text search index for hybrid RAG
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_fts
    ON public.knowledge_chunks
    USING gin (to_tsvector('english', content));

-- Hybrid RAG RPC (Gap 3 fix)
CREATE OR REPLACE FUNCTION public.hybrid_rag_search(
    query_embedding VECTOR(3072),
    query_text TEXT,
    match_count INT DEFAULT 5,
    rrf_k INT DEFAULT 60
)
RETURNS TABLE (
    id UUID,
    source TEXT,
    crop_name TEXT,
    content TEXT,
    semantic_score FLOAT,
    keyword_score FLOAT,
    rrf_score FLOAT
) AS $$
BEGIN
    RETURN QUERY
    WITH semantic AS (
        SELECT kc.id, kc.source, kc.crop_name, kc.content,
               1 - (kc.embedding <=> query_embedding) AS score,
               ROW_NUMBER() OVER (ORDER BY kc.embedding <=> query_embedding) AS rank
        FROM knowledge_chunks kc
        ORDER BY kc.embedding <=> query_embedding
        LIMIT match_count * 3
    ),
    keyword AS (
        SELECT kc.id, kc.source, kc.crop_name, kc.content,
               ts_rank_cd(to_tsvector('english', kc.content),
                           plainto_tsquery('english', query_text)) AS score,
               ROW_NUMBER() OVER (
                   ORDER BY ts_rank_cd(to_tsvector('english', kc.content),
                                       plainto_tsquery('english', query_text)) DESC
               ) AS rank
        FROM knowledge_chunks kc
        WHERE to_tsvector('english', kc.content) @@ plainto_tsquery('english', query_text)
        LIMIT match_count * 3
    ),
    combined AS (
        SELECT COALESCE(s.id, k.id) AS id,
               COALESCE(s.source, k.source) AS source,
               COALESCE(s.crop_name, k.crop_name) AS crop_name,
               COALESCE(s.content, k.content) AS content,
               COALESCE(s.score, 0.0) AS semantic_score,
               COALESCE(k.score, 0.0) AS keyword_score,
               COALESCE(1.0 / (rrf_k + s.rank), 0.0) +
               COALESCE(1.0 / (rrf_k + k.rank), 0.0) AS rrf_score
        FROM semantic s
        FULL OUTER JOIN keyword k ON s.id = k.id
    )
    SELECT combined.id, combined.source, combined.crop_name, combined.content,
           combined.semantic_score, combined.keyword_score, combined.rrf_score
    FROM combined
    ORDER BY combined.rrf_score DESC
    LIMIT match_count;
END;
$$ LANGUAGE plpgsql STABLE;

-- ============================================================
-- 5. AGRONOMIST ASSIGNMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.agronomist_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone TEXT NOT NULL,
    name TEXT NOT NULL,
    crop_type TEXT NOT NULL,
    region TEXT DEFAULT 'Narpala, AP',
    is_active BOOLEAN DEFAULT true
);

-- ============================================================
-- 6. NOTARY KEY REGISTRY (Vault-Backed Secure Storage)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.notary_key_registry (
    key_version TEXT PRIMARY KEY,
    public_key_pem TEXT NOT NULL,
    active_from TIMESTAMPTZ NOT NULL DEFAULT now(),
    active_to TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION public.get_active_notary_key()
RETURNS TABLE (
    key_version TEXT,
    public_key_pem TEXT,
    private_key_pem TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        nkr.key_version, 
        nkr.public_key_pem, 
        ds.decrypted_secret::text AS private_key_pem
    FROM notary_key_registry nkr
    JOIN vault.decrypted_secrets ds ON ds.name = 'notary_private_' || nkr.key_version
    WHERE nkr.active_from <= now()
      AND (nkr.active_to IS NULL OR nkr.active_to > now())
    ORDER BY nkr.active_from DESC
    LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.get_notary_public_keys()
RETURNS TABLE (
    version TEXT,
    "publicKeyPEM" TEXT,
    "activeFrom" TIMESTAMPTZ,
    "activeTo" TIMESTAMPTZ
) AS $$
BEGIN
    RETURN QUERY
    SELECT key_version, public_key_pem, active_from, active_to
    FROM notary_key_registry
    ORDER BY active_from DESC;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ============================================================
-- 7. NOTIFICATIONS (Issue 4 Fix)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id TEXT NOT NULL,
    type TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}',
    read BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT timezone('utc', now())
);

-- ============================================================
-- 8. SLA ESCALATION SCHEDULER (Sprint 3, Task 9)
-- ============================================================
-- Schedule automatic SLA escalation check every 15 minutes
SELECT cron.schedule('escalate-expired-tier2', '*/15 * * * *', 'SELECT public.process_expired_tier2_reviews()');
