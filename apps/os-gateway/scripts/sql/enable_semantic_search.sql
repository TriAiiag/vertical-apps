-- ═══════════════════════════════════════════════════════════════════════
-- JAYEONE OS: Semantic Vector Search Migration
-- Enables pgvector and adds embedding capabilities to the knowledge vault.
-- Allows Jayeone to "Search like Google" over its own AI history.
-- ═══════════════════════════════════════════════════════════════════════

-- 1. Enable the pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Add embedding column to the vault table
-- 768 dimensions for Gemini text-embedding-004
ALTER TABLE public.intelligence_vault 
ADD COLUMN IF NOT EXISTS embedding vector(768);

-- 3. Create a fast index for semantic search (HNSW)
-- This makes search sub-10ms even with 1M records
CREATE INDEX IF NOT EXISTS idx_vault_embedding_hnsw 
ON public.intelligence_vault 
USING hnsw (embedding vector_cosine_ops);

-- 4. The "Google Search" Function
-- Finds the most similar past answers based on vector proximity
CREATE OR REPLACE FUNCTION public.match_knowledge (
  query_embedding vector(768),
  match_threshold float,
  match_count int,
  filter_domain text DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  domain TEXT,
  prompt TEXT,
  response TEXT,
  confidence NUMERIC,
  language TEXT,
  similarity float
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    v.id,
    v.domain,
    v.prompt,
    v.response,
    v.confidence,
    v.language,
    1 - (v.embedding <=> query_embedding) AS similarity
  FROM public.intelligence_vault v
  WHERE 1 - (v.embedding <=> query_embedding) > match_threshold
    AND (filter_domain IS NULL OR v.domain = filter_domain)
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;

-- 5. Helper to check index status
COMMENT ON FUNCTION public.match_knowledge IS 
'Performs semantic similarity search over Jayeone AI knowledge. similarity > 0.8 is a "High Confidence" Google-like hit.';
