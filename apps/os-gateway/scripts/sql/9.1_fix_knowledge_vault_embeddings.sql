-- ═══════════════════════════════════════════════════════════════════════
-- JAYEONE OS: Knowledge Vault Embedding Fix
-- Enables pgvector and adds 768-D embeddings to the REAL active table.
-- Targets: public.knowledge_vault
-- ═══════════════════════════════════════════════════════════════════════

-- 1. Enable the pgvector extension (if not already enabled)
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Add embedding column to knowledge_vault
-- 3072 dimensions for Gemini embedding-001
ALTER TABLE public.knowledge_vault 
DROP COLUMN IF EXISTS embedding;

ALTER TABLE public.knowledge_vault 
ADD COLUMN IF NOT EXISTS embedding vector(3072);

-- 2.1 Deduplicate topics before adding unique constraint
-- Keeps only the most recent record for each topic
DELETE FROM public.knowledge_vault a
USING public.knowledge_vault b
WHERE a.id < b.id 
  AND a.topic = b.topic;

-- 3. Add unique constraint to topic to support upserts
ALTER TABLE public.knowledge_vault
DROP CONSTRAINT IF EXISTS knowledge_vault_topic_unique;

ALTER TABLE public.knowledge_vault
ADD CONSTRAINT knowledge_vault_topic_unique UNIQUE (topic);

-- 4. Create a fast index for semantic search (IVFFLAT)
-- IVFFLAT supports up to 16,000 dimensions (HNSW is capped at 2000)
CREATE INDEX IF NOT EXISTS idx_knowledge_vault_embedding_ivfflat 
ON public.knowledge_vault 
USING ivfflat (embedding vector_cosine_ops) WITH (lists = 10);

-- 5. Create the Jayeone "Match Knowledge" RPC
-- Optimized for the knowledge_vault schema (topic, raw_text)
CREATE OR REPLACE FUNCTION public.match_knowledge (
  query_embedding vector(3072),
  match_threshold float,
  match_count int,
  filter_domain text DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  topic TEXT,
  raw_text TEXT,
  source_type TEXT,
  status TEXT,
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
    v.topic,
    v.raw_text,
    v.source_type,
    v.status,
    v.confidence,
    v.language,
    1 - (v.embedding <=> query_embedding) AS similarity
  FROM public.knowledge_vault v
  WHERE 1 - (v.embedding <=> query_embedding) > match_threshold
    AND (filter_domain IS NULL OR v.source_type = filter_domain)
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;

COMMENT ON FUNCTION public.match_knowledge IS 
'Performs semantic similarity search over the knowledge_vault. similarity > 0.8 is a "High Confidence" hit.';
