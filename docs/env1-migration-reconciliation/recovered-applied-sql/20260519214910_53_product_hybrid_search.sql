-- RECOVERED: applied SQL for remote-ledger entry 20260519214910 (ledger name: 53_product_hybrid_search)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Jayeone OS: Product Hybrid Semantic Search (v53.0)
-- This migration enables vector embeddings and keyword search directly on the products table.

-- 1. Ensure pgvector extension is enabled
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Add embedding column to products (768 dimensions for Gemini text-embedding-004)
ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS embedding vector(768);

-- 3. Add Full Text Search (FTS) generated vector column for exact matches on name and description
ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS fts_vector tsvector
GENERATED ALWAYS AS (
  to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, '') || ' ' || coalesce(category, ''))
) STORED;

-- 4. Create GIN index for fast keyword matching
CREATE INDEX IF NOT EXISTS idx_products_fts ON public.products USING GIN(fts_vector);

-- 5. Create HNSW index for high-speed sub-10ms semantic searches
CREATE INDEX IF NOT EXISTS idx_products_embedding_hnsw
ON public.products
USING hnsw (embedding vector_cosine_ops);

-- 6. Create the Hybrid Search RPC Function (BM25 30% + Vector Proximity 70% + Exact Boost)
CREATE OR REPLACE FUNCTION public.search_products_hybrid(
  query_embedding vector(768),
  query_text TEXT,
  match_count INT DEFAULT 10
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  description TEXT,
  price_per_unit NUMERIC,
  unit_type TEXT,
  video_url TEXT,
  image_url TEXT,
  stock_available NUMERIC,
  farmer_id UUID,
  is_active BOOLEAN,
  created_at TIMESTAMP WITH TIME ZONE,
  category TEXT,
  purity_score INTEGER,
  last_scan_at TIMESTAMP WITH TIME ZONE,
  arbiter_status TEXT,
  image TEXT,
  available_quantity INTEGER,
  market_grade TEXT,
  cluster_id UUID,
  similarity FLOAT,
  fts_rank REAL,
  combined_score FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.name,
    p.description,
    p.price_per_unit,
    p.unit_type,
    p.video_url,
    p.image_url,
    p.stock_available,
    p.farmer_id,
    p.is_active,
    p.created_at,
    p.category,
    p.purity_score,
    p.last_scan_at,
    p.arbiter_status,
    p.image,
    p.available_quantity,
    p.market_grade,
    p.cluster_id,
    (1 - (p.embedding <=> query_embedding))::FLOAT AS similarity,
    ts_rank(p.fts_vector, plainto_tsquery('english', query_text))::REAL AS fts_rank,
    (
      (0.7 * (1 - (p.embedding <=> query_embedding))) +
      (0.3 * ts_rank(p.fts_vector, plainto_tsquery('english', query_text))) +
      (CASE WHEN p.name ILIKE '%' || query_text || '%' THEN 0.5 ELSE 0 END)
    )::FLOAT AS combined_score
  FROM public.products p
  WHERE p.is_active = TRUE
    AND (
      p.embedding IS NOT NULL OR p.fts_vector @@ plainto_tsquery('english', query_text) OR p.name ILIKE '%' || query_text || '%'
    )
  ORDER BY combined_score DESC
  LIMIT match_count;
END;
$$;

COMMENT ON FUNCTION public.search_products_hybrid IS
  'Performs multi-modal hybrid semantic search over crop products matching exact keywords and conceptual embeddings.';
