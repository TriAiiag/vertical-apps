-- ═══════════════════════════════════════════════════════════════════════════════
-- JAYEONE OS: Embedding Safety Functions v2
-- Required by embeddings.ts schema discovery layer.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Dimension reader ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_vector_dimension(
    p_table  TEXT,
    p_column TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
    v_type TEXT;
    v_dim  INTEGER;
BEGIN
    SELECT udt_name INTO v_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = p_table
      AND column_name  = p_column;

    IF v_type IS NULL THEN RETURN NULL; END IF;

    -- Handles both 'vector' and 'halfvec' type names
    SELECT (regexp_match(udt_name, '\((\d+)\)'))[1]::INTEGER INTO v_dim
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = p_table
      AND column_name  = p_column;

    -- Fallback: query pg_attribute for atttypmod
    IF v_dim IS NULL THEN
        SELECT (atttypmod - 4)::INTEGER INTO v_dim
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname  = 'public'
          AND c.relname  = p_table
          AND a.attname  = p_column
          AND a.attnum   > 0;
    END IF;

    RETURN v_dim;
END;
$$;

-- ─── 2. Column info reader ────────────────────────────────────────────────────
-- Returns column type (halfvec vs vector) so embeddings.ts knows
-- what storage format the DB expects.
CREATE OR REPLACE FUNCTION public.get_embedding_column_info()
RETURNS TABLE(
    column_type  TEXT,
    dimensions   INTEGER,
    has_index    BOOLEAN,
    pgvector_ver TEXT
)
LANGUAGE plpgsql AS $$
DECLARE
    v_col_type   TEXT;
    v_dim        INTEGER;
    v_has_index  BOOLEAN;
    v_pgvec_ver  TEXT;
BEGIN
    -- Column type
    SELECT udt_name INTO v_col_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'knowledge_vault'
      AND column_name  = 'embedding';

    -- Dimensions via atttypmod
    SELECT (atttypmod - 4)::INTEGER INTO v_dim
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'knowledge_vault'
      AND a.attname = 'embedding'
      AND a.attnum  > 0;

    -- Index existence
    SELECT EXISTS(
        SELECT 1 FROM pg_indexes
        WHERE tablename  = 'knowledge_vault'
          AND indexname LIKE '%embedding%'
    ) INTO v_has_index;

    -- pgvector version
    SELECT extversion INTO v_pgvec_ver
    FROM pg_extension
    WHERE extname = 'vector';

    RETURN QUERY
    SELECT
        COALESCE(v_col_type, 'not_found'),
        v_dim,
        COALESCE(v_has_index, FALSE),
        v_pgvec_ver;
END;
$$;

COMMENT ON FUNCTION public.get_vector_dimension IS
    'Returns vector column dimension. Works for both vector and halfvec types.';

COMMENT ON FUNCTION public.get_embedding_column_info IS
    'Returns full embedding column metadata. Called by embeddings.ts on startup '
    'to discover pgvector version, column type, and index availability.';

-- ─── 3. Scale monitor ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.check_kb_scale()
RETURNS TABLE(
    total_records           BIGINT,
    records_with_embeddings BIGINT,
    index_recommended       BOOLEAN,
    action                  TEXT
)
LANGUAGE sql AS $$
    SELECT
        COUNT(*)                                       AS total_records,
        COUNT(*) FILTER (WHERE embedding IS NOT NULL)  AS records_with_embeddings,
        COUNT(*) > 10000                               AS index_recommended,
        CASE
            WHEN COUNT(*) <= 1000  THEN 'Healthy. Sequential scan is optimal at this scale.'
            WHEN COUNT(*) <= 10000 THEN 'Growing. Start planning pgvector upgrade or 768-D migration.'
            WHEN COUNT(*) <= 50000 THEN 'Index recommended. Upgrade pgvector or run 768-D migration.'
            ELSE                        'URGENT: Performance degraded. Index required immediately.'
        END AS action
    FROM public.knowledge_vault;
$$;

-- ─── 4. Future HNSW migration (768-D) — DO NOT RUN NOW ───────────────────────
-- When text-embedding-004 (768-D) becomes authorized on the API key:
--
-- STEP 1: Verify all records are at 768-D
--   SELECT COUNT(*) FROM knowledge_vault
--   WHERE embedding_dimensions != 768 AND embedding IS NOT NULL;
--   -- Must return 0 before proceeding
--
-- STEP 2: Resize column and rebuild with HNSW
--   BEGIN;
--     DROP INDEX IF EXISTS idx_knowledge_vault_embedding_halfvec;
--     DROP INDEX IF EXISTS idx_knowledge_vault_embedding_ivfflat;
--     ALTER TABLE knowledge_vault DROP COLUMN embedding;
--     ALTER TABLE knowledge_vault ADD COLUMN embedding vector(768);
--     CREATE INDEX idx_knowledge_vault_embedding_hnsw
--       ON knowledge_vault
--       USING hnsw (embedding vector_cosine_ops)
--       WITH (m = 16, ef_construction = 64);
--   COMMIT;
--
-- STEP 3: Update match_knowledge() parameter type to vector(768)
-- STEP 4: Verify: SELECT * FROM embedding_model_audit;
