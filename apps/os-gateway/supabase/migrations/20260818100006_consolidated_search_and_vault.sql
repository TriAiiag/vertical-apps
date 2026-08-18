-- ====================================================================
-- Jayeon OS: Consolidated Search and Vault Migration
-- File: 20260818100006_consolidated_search_and_vault.sql
-- Domain: PostGIS Spatial Queries, Fulltext Search, Vector Knowledge Vault
-- ====================================================================

-- 1. Enable Extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. PostGIS Spatial Cache for Rural Clusters (from 45.0)
CREATE TABLE IF NOT EXISTS public.geo_cache (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lat NUMERIC(10, 7) NOT NULL,
    lng NUMERIC(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    crop TEXT,
    confidence NUMERIC(5, 2) DEFAULT 0.90,
    cached_data JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure geom column populated
UPDATE public.geo_cache
SET geom = ST_SetSRID(ST_MakePoint(lng::double precision, lat::double precision), 4326)
WHERE geom IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_geocache_geom ON public.geo_cache USING GIST(geom);

-- 3. Dynamic Drop Cleanup for Search Functions
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public'
          AND p.proname IN ('find_nearby_cache', 'match_knowledge', 'check_kb_scale')
    ) LOOP
        EXECUTE format('DROP FUNCTION IF EXISTS public.%I(%s) CASCADE;', r.proname, r.args);
    END LOOP;
END $$;

-- 4. PostGIS Nearby Cache RPC (from 45.0)
CREATE OR REPLACE FUNCTION public.find_nearby_cache(
    p_lat NUMERIC,
    p_lng NUMERIC,
    p_radius_km NUMERIC DEFAULT 5.0
)
RETURNS SETOF public.geo_cache
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT * FROM public.geo_cache
    WHERE ST_DWithin(
        geom::geography,
        ST_SetSRID(ST_MakePoint(p_lng::double precision, p_lat::double precision), 4326)::geography,
        (p_radius_km * 1000)::double precision
    )
    AND confidence >= 0.88
    AND created_at > NOW() - INTERVAL '72 hours'
    ORDER BY ST_Distance(
        geom::geography,
        ST_SetSRID(ST_MakePoint(p_lng::double precision, p_lat::double precision), 4326)::geography
    )
    LIMIT 1;
$$;

-- 5. Intelligence Vault Partitioned (from 46.0)
CREATE TABLE IF NOT EXISTS public.intelligence_vault_partitioned (
    id UUID DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id),
    prompt TEXT,
    response TEXT,
    embedding vector(768),
    fts_vector tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(prompt,''))) STORED,
    tier TEXT,
    gold_label BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE IF NOT EXISTS public.iv_2026_06 PARTITION OF public.intelligence_vault_partitioned FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');
CREATE TABLE IF NOT EXISTS public.iv_2026_07 PARTITION OF public.intelligence_vault_partitioned FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE IF NOT EXISTS public.iv_2026_08 PARTITION OF public.intelligence_vault_partitioned FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');

CREATE INDEX IF NOT EXISTS idx_iv_part_fts ON public.intelligence_vault_partitioned USING GIN (fts_vector);
CREATE INDEX IF NOT EXISTS idx_iv_part_pipeline ON public.intelligence_vault_partitioned (gold_label, tier, created_at DESC);

-- 6. Knowledge Vault Semantic Similarity (from 9.2, 50.0)
CREATE TABLE IF NOT EXISTS public.knowledge_vault (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    category TEXT,
    content TEXT NOT NULL,
    embedding vector(768),
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.match_knowledge(
    query_embedding vector(768),
    match_threshold NUMERIC DEFAULT 0.70,
    match_count INTEGER DEFAULT 5
)
RETURNS TABLE (
    id UUID,
    title TEXT,
    category TEXT,
    content TEXT,
    similarity NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        id,
        title,
        category,
        content,
        (1 - (knowledge_vault.embedding <=> query_embedding))::numeric AS similarity
    FROM public.knowledge_vault
    WHERE (1 - (knowledge_vault.embedding <=> query_embedding)) >= match_threshold
    ORDER BY similarity DESC
    LIMIT match_count;
$$;

-- 7. Privilege Revocations
REVOKE EXECUTE ON FUNCTION public.find_nearby_cache FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.match_knowledge FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_nearby_cache TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.match_knowledge TO authenticated, service_role;
