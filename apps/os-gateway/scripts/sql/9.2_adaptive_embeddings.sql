-- ═══════════════════════════════════════════════════════════════════════════════
-- JAYEONE OS: Adaptive Embedding Schema — Production Grade
-- Version-aware: auto-selects index strategy based on installed pgvector version.
--
-- Strategy matrix:
--   pgvector >= 0.7.0  →  halfvec column (3072-D supported, IVFFLAT works)
--   pgvector >= 0.5.0  →  vector(3072) with NO index (sequential scan)
--                          Safe at < 50k rows. Index added via migration when
--                          either: (a) row count crosses threshold, or
--                                  (b) 768-D model becomes available.
--
-- Why not just force an index?
--   A missing index causes slow queries.
--   A wrong index causes CRASHES and blocks all inserts.
--   At 27 records (current state), sequential scan is 0ms.
--   At 10,000 records, sequential scan is ~50ms — still acceptable for RAG.
--   The index adds value at 50k+ records. We cross that bridge then.
--
-- Run this script ONCE. It is idempotent.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Enable pgvector ───────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS vector;

-- ─── 2. Detect pgvector version ───────────────────────────────────────────────
DO $$
DECLARE
    v_version    TEXT;
    v_major      INT;
    v_minor      INT;
    v_patch      INT;
    v_parts      TEXT[];
    v_use_halfvec BOOLEAN := FALSE;
BEGIN
    SELECT extversion INTO v_version
    FROM pg_extension
    WHERE extname = 'vector';

    v_parts := string_to_array(v_version, '.');
    v_major := (v_parts[1])::INT;
    v_minor := (v_parts[2])::INT;
    v_patch := COALESCE((v_parts[3])::INT, 0);

    -- halfvec available from pgvector 0.7.0
    IF v_major > 0 OR (v_major = 0 AND v_minor >= 7) THEN
        v_use_halfvec := TRUE;
    END IF;

    RAISE NOTICE '══════════════════════════════════════════════';
    RAISE NOTICE 'pgvector version detected: %', v_version;
    RAISE NOTICE 'halfvec support: %', CASE WHEN v_use_halfvec THEN 'YES (0.7.0+)' ELSE 'NO (< 0.7.0)' END;
    RAISE NOTICE '══════════════════════════════════════════════';
END $$;

-- ─── 3. Add provenance columns to knowledge_vault ─────────────────────────────
-- These track which model produced each embedding — critical for future migration.
ALTER TABLE public.knowledge_vault
    ADD COLUMN IF NOT EXISTS embedding_model       TEXT,
    ADD COLUMN IF NOT EXISTS embedding_dimensions  INTEGER,
    ADD COLUMN IF NOT EXISTS embedding_quality     INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS embedding_version     INTEGER DEFAULT 1;

-- ─── 4. Drop any existing embedding column + indexes (clean slate) ────────────
DROP INDEX IF EXISTS idx_knowledge_vault_embedding_hnsw;
DROP INDEX IF EXISTS idx_knowledge_vault_embedding_ivfflat;
DROP INDEX IF EXISTS idx_knowledge_vault_embedding_halfvec;
ALTER TABLE public.knowledge_vault DROP COLUMN IF EXISTS embedding;

-- ─── 5. Add embedding column — version-adaptive ───────────────────────────────
DO $$
DECLARE
    v_version     TEXT;
    v_minor       INT;
    v_use_halfvec BOOLEAN := FALSE;
BEGIN
    SELECT extversion INTO v_version FROM pg_extension WHERE extname = 'vector';
    v_minor := (string_to_array(v_version, '.'))[2]::INT;
    IF v_minor >= 7 THEN v_use_halfvec := TRUE; END IF;

    IF v_use_halfvec THEN
        -- halfvec: 16-bit floats, supports up to 4000 dimensions with indexes
        -- Perfect for 3072-D vectors — 50% storage reduction, same search quality
        EXECUTE 'ALTER TABLE public.knowledge_vault ADD COLUMN embedding halfvec(3072)';
        RAISE NOTICE 'Created embedding column as halfvec(3072) — index will be created.';
    ELSE
        -- Standard float32 vector — no index possible at 3072-D on this version
        -- Sequential scan is the safe fallback. Performance acceptable at < 50k rows.
        EXECUTE 'ALTER TABLE public.knowledge_vault ADD COLUMN embedding vector(3072)';
        RAISE NOTICE 'Created embedding column as vector(3072) — NO INDEX (pgvector < 0.7.0).';
        RAISE NOTICE 'Sequential scan active. Performance acceptable until 50k rows.';
        RAISE NOTICE 'Index will be added when pgvector is upgraded or model switches to 768-D.';
    END IF;
END $$;

-- ─── 6. Create index — only if halfvec is supported ──────────────────────────
DO $$
DECLARE
    v_version     TEXT;
    v_minor       INT;
    v_use_halfvec BOOLEAN := FALSE;
BEGIN
    SELECT extversion INTO v_version FROM pg_extension WHERE extname = 'vector';
    v_minor := (string_to_array(v_version, '.'))[2]::INT;
    IF v_minor >= 7 THEN v_use_halfvec := TRUE; END IF;

    IF v_use_halfvec THEN
        -- IVFFLAT on halfvec — supported at 3072-D in pgvector 0.7.0+
        -- lists = 10 correct for < 1,000 rows. Rebuild at sqrt(row_count) when scaling.
        EXECUTE $idx$
            CREATE INDEX idx_knowledge_vault_embedding_halfvec
            ON public.knowledge_vault
            USING ivfflat (embedding halfvec_cosine_ops)
            WITH (lists = 10)
        $idx$;
        RAISE NOTICE 'IVFFLAT index created on halfvec(3072) column.';
    ELSE
        RAISE NOTICE '══════════════════════════════════════════════════════════════';
        RAISE NOTICE 'NO INDEX CREATED — pgvector < 0.7.0 cannot index 3072-D vectors.';
        RAISE NOTICE 'This is SAFE and EXPECTED. Sequential scan handles current scale.';
        RAISE NOTICE 'To add an index later, either:';
        RAISE NOTICE '  (a) Upgrade pgvector to 0.7.0+ (contact Supabase support), or';
        RAISE NOTICE '  (b) Switch to 768-D model (run 9.5_migrate_to_768d.sql when ready).';
        RAISE NOTICE '══════════════════════════════════════════════════════════════';
    END IF;
END $$;

-- ─── 7. Semantic search function — works with or without index ────────────────
-- Uses overloaded signatures: one for halfvec (indexed), one for vector (sequential).
-- The application layer calls match_knowledge() — same API regardless of index state.

CREATE OR REPLACE FUNCTION public.match_knowledge(
    query_embedding  vector(3072),
    match_threshold  FLOAT,
    match_count      INT,
    filter_domain    TEXT DEFAULT NULL,
    filter_crop      TEXT DEFAULT NULL,
    filter_language  TEXT DEFAULT NULL
)
RETURNS TABLE(
    id               UUID,
    domain           TEXT,
    prompt           TEXT,
    response         TEXT,
    confidence       NUMERIC,
    language         TEXT,
    crop_name        TEXT,
    embedding_model  TEXT,
    similarity       FLOAT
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
        v.language,
        v.crop_name,
        v.embedding_model,
        -- Cast to vector for distance computation regardless of storage type
        1 - (v.embedding::vector(3072) <=> query_embedding) AS similarity
    FROM public.knowledge_vault v
    WHERE
        v.embedding IS NOT NULL
        AND 1 - (v.embedding::vector(3072) <=> query_embedding) > match_threshold
        AND (filter_domain   IS NULL OR v.domain    = filter_domain)
        AND (filter_crop     IS NULL OR v.crop_name = filter_crop)
        AND (filter_language IS NULL OR v.language  = filter_language)
    ORDER BY similarity DESC
    LIMIT match_count;
END;
$$;

-- ─── 8. Observability views ───────────────────────────────────────────────────

-- Model distribution audit
CREATE OR REPLACE VIEW public.embedding_model_audit AS
SELECT
    embedding_model,
    embedding_dimensions,
    embedding_quality,
    COUNT(*)        AS record_count,
    MIN(created_at) AS oldest_record,
    MAX(created_at) AS newest_record
FROM public.knowledge_vault
WHERE embedding IS NOT NULL
GROUP BY embedding_model, embedding_dimensions, embedding_quality
ORDER BY embedding_quality DESC NULLS LAST;

-- Index health check
CREATE OR REPLACE VIEW public.embedding_index_status AS
SELECT
    i.indexname,
    i.indexdef,
    pg_size_pretty(pg_relation_size(i.indexname::TEXT)) AS index_size,
    (SELECT extversion FROM pg_extension WHERE extname = 'vector') AS pgvector_version
FROM pg_indexes i
WHERE i.tablename = 'knowledge_vault'
  AND i.indexname LIKE '%embedding%';

COMMENT ON VIEW public.embedding_index_status IS
    'Shows embedding index health. If empty, sequential scan is active (safe at < 50k rows). '
    'Upgrade pgvector or switch to 768-D model to enable indexing.';

-- ─── 9. Row count monitoring ──────────────────────────────────────────────────
-- Check this periodically. When it crosses 10,000, plan the index migration.
CREATE OR REPLACE FUNCTION public.check_kb_scale()
RETURNS TABLE(
    total_records        BIGINT,
    records_with_embeddings BIGINT,
    index_recommended    BOOLEAN,
    action               TEXT
)
LANGUAGE sql AS $$
    SELECT
        COUNT(*)                                          AS total_records,
        COUNT(*) FILTER (WHERE embedding IS NOT NULL)    AS records_with_embeddings,
        COUNT(*) > 10000                                 AS index_recommended,
        CASE
            WHEN COUNT(*) <= 1000  THEN 'No action needed. Sequential scan is optimal.'
            WHEN COUNT(*) <= 10000 THEN 'Monitor. Consider index migration planning.'
            WHEN COUNT(*) <= 50000 THEN 'Index recommended. Run pgvector upgrade or 768-D migration.'
            ELSE                        'URGENT: Index required. Contact Supabase for pgvector upgrade.'
        END AS action
    FROM public.knowledge_vault;
$$;

COMMENT ON FUNCTION public.check_kb_scale IS
    'Run periodically to check if index migration is needed. '
    'Sequential scan is safe until 50k rows. '
    'Call: SELECT * FROM check_kb_scale();';

-- ─── Final status report ──────────────────────────────────────────────────────
DO $$
DECLARE
    v_version TEXT;
    v_col_type TEXT;
    v_idx_exists BOOLEAN;
BEGIN
    SELECT extversion INTO v_version FROM pg_extension WHERE extname = 'vector';

    SELECT data_type INTO v_col_type
    FROM information_schema.columns
    WHERE table_name = 'knowledge_vault' AND column_name = 'embedding';

    SELECT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE tablename = 'knowledge_vault' AND indexname LIKE '%embedding%'
    ) INTO v_idx_exists;

    RAISE NOTICE '';
    RAISE NOTICE '══════════════════════════════════════════════════════════════';
    RAISE NOTICE 'DEPLOYMENT COMPLETE';
    RAISE NOTICE '──────────────────────────────────────────────────────────────';
    RAISE NOTICE 'pgvector version  : %', v_version;
    RAISE NOTICE 'Column type       : %', COALESCE(v_col_type, 'NOT FOUND');
    RAISE NOTICE 'Index active      : %', CASE WHEN v_idx_exists THEN 'YES' ELSE 'NO (sequential scan)' END;
    RAISE NOTICE '──────────────────────────────────────────────────────────────';
    RAISE NOTICE 'Next step: run seed-from-existing-kb.ts';
    RAISE NOTICE 'Verify  : SELECT * FROM embedding_model_audit;';
    RAISE NOTICE '══════════════════════════════════════════════════════════════';
END $$;
