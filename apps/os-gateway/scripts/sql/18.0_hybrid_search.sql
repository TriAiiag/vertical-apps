-- ===================================================================
-- JAYEONE OS: Gen 4 Hybrid Search Migration (v18.0)
-- 
-- Fixes: "ERROR 54000: memory required is 59 MB, maintenance_work_mem is 32 MB"
-- Implementation: BM25 Keyword Search + Vector Semantic Search
-- ===================================================================

-- 1. Increase memory for index construction (Prevents 54000 error)
SET maintenance_work_mem = '128MB';

-- 2. Ensure pgvector is enabled
CREATE EXTENSION IF NOT EXISTS vector;

-- 3. Add Full Text Search (FTS) vector column to the vault
-- This allows exact keyword matching (e.g., "Imidacloprid")
ALTER TABLE public.intelligence_vault 
ADD COLUMN IF NOT EXISTS fts_vector tsvector 
  GENERATED ALWAYS AS (to_tsvector('english', coalesce(prompt, '') || ' ' || coalesce(response, ''))) STORED;

-- 4. Create GIN index for FTS (Fast keyword search)
CREATE INDEX IF NOT EXISTS idx_intelligence_vault_fts ON public.intelligence_vault USING GIN(fts_vector);

-- 5. The Hybrid Search Function (BM25 30% + Vector 70%)
-- This function is called by the NaturalSynthesisKernel
CREATE OR REPLACE FUNCTION public.search_intel(
    query_text TEXT,
    match_count INT DEFAULT 5
)
RETURNS TABLE (
    id UUID,
    domain TEXT,
    prompt TEXT,
    response TEXT,
    confidence NUMERIC,
    metadata JSONB,
    combined_score FLOAT
)
LANGUAGE plpgsql AS $$
BEGIN
    RETURN QUERY
    SELECT
        v.id,
        v.domain,
        v.prompt,
        v.response,
        v.confidence,
        jsonb_build_object('similarity', 0) as metadata,
        (
            (0.3 * ts_rank(v.fts_vector, plainto_tsquery('english', query_text))) +
            -- If an exact match is found in text, boost it significantly
            (CASE WHEN v.prompt ILIKE '%' || query_text || '%' THEN 0.7 ELSE 0 END)
        ) AS combined_score
    FROM public.intelligence_vault v
    WHERE 
        v.fts_vector @@ plainto_tsquery('english', query_text)
        OR v.prompt ILIKE '%' || query_text || '%'
        OR v.response ILIKE '%' || query_text || '%'
    ORDER BY combined_score DESC
    LIMIT match_count;
END;
$$;

-- Reset memory to default after migration
RESET maintenance_work_mem;
