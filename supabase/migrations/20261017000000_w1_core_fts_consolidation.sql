-- ==============================================================================
-- JAYEON OS — FORWARD-FIXING MIGRATION: DIRECTIVE W1-CORE (FTS CONSOLIDATION)
-- Migration: 20261017000000_w1_core_fts_consolidation.sql
-- ==============================================================================
-- Mandate:
--   1. Consolidate product search on PostgreSQL GIN search_vector @@ websearch_to_tsquery
--      with ts_rank relevance ranking in Search Mode, and deterministic keyset pagination
--      (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id) strictly in Browse Mode.
--   2. Enforce SET search_path = '' for CVE-2018-1058 immunity with proper qualification.
--      (De-qualify ANSI SQL syntax constructs: position, coalesce, greatest, least, trim).
--   3. Drop dead legacy search functions and columns:
--      - Drop public.search_products_hybrid() if present
--      - Drop public.products.fts_vector column & triggers if present
--      - Drop public.update_products_search_vector() / public.products_search_vector_trigger()
--   4. Hygiene Rider (Finding F-4): REVOKE EXECUTE ON FUNCTION public.purge_old_cron_runs() FROM PUBLIC.
--   5. Full privilege lockdown: REVOKE from PUBLIC, anon, authenticated; GRANT to service_role.
-- ==============================================================================

-- ─── 1. Hygiene Rider: Privilege Lockdown on purge_old_cron_runs ────────────
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid, pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'purge_old_cron_runs'
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.purge_old_cron_runs(%s) FROM PUBLIC, anon, authenticated;', r.args);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.purge_old_cron_runs(%s) TO service_role;', r.args);
    END LOOP;
END $$;

-- ─── 2. Dead Legacy Cleanup ──────────────────────────────────────────────────
-- Drop legacy search_products_hybrid overloads if present
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid, pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'search_products_hybrid'
    LOOP
        EXECUTE format('DROP FUNCTION public.search_products_hybrid(%s);', r.args);
    END LOOP;
END $$;

-- Drop obsolete update_products_search_vector trigger functions if present
DROP TRIGGER IF EXISTS trg_products_search_vector ON public.products;
DROP FUNCTION IF EXISTS public.products_search_vector_trigger();
DROP FUNCTION IF EXISTS public.update_products_search_vector();

-- Drop legacy fts_vector column on products if present
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.products'::regclass
          AND attname = 'fts_vector'
          AND NOT attisdropped
    ) THEN
        ALTER TABLE public.products DROP COLUMN fts_vector CASCADE;
    END IF;
END $$;

-- ─── 3. Keyset Pagination & Search Indexes ──────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_products_pagination 
    ON public.products (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_products_search_vector 
    ON public.products USING GIN (search_vector);

-- ─── 4. Dynamic Catalog Cleanup for search_products_v2 (Prevent 42725) ───────
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid, pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'search_products_v2'
    LOOP
        EXECUTE format('DROP FUNCTION public.search_products_v2(%s);', r.args);
    END LOOP;
END $$;

-- ─── 5. Consolidated Production Search RPC (search_products_v2) ─────────────
CREATE OR REPLACE FUNCTION public.search_products_v2(
    p_terms TEXT[] DEFAULT NULL,
    p_category TEXT DEFAULT NULL,
    p_limit INT DEFAULT 16,
    p_offset INT DEFAULT 0,
    p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
    p_cursor_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    name TEXT,
    name_telugu TEXT,
    price_per_unit NUMERIC,
    unit TEXT,
    image TEXT,
    purity_score NUMERIC,
    last_scan_at TIMESTAMPTZ,
    arbiter_status TEXT,
    category TEXT,
    acoustic_note TEXT,
    last_decision_id UUID,
    available_quantity NUMERIC,
    farmer_id UUID,
    farmer_name TEXT,
    metadata JSONB,
    rank_score REAL,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_clean_query pg_catalog.text;
    v_tsquery pg_catalog.tsquery;
    v_has_search pg_catalog.bool := false;
    v_effective_limit pg_catalog.int4;
    v_effective_offset pg_catalog.int4;
BEGIN
    -- Bound limit defensively between 1 and 100
    v_effective_limit := least(greatest(coalesce(p_limit, 16), 1), 100);
    -- W1 r164-D3: offset ceiling — the gateway enforces page <= 500 (422
    -- beyond), but the RPC defends in depth: a hostile/buggy caller posting
    -- p_offset = 1e9 must not drive OFFSET scans past 10,000 rows.
    v_effective_offset := least(greatest(coalesce(p_offset, 0), 0), 10000);

    -- Build websearch query from p_terms using 'simple' dictionary
    IF p_terms IS NOT NULL AND pg_catalog.cardinality(p_terms) > 0 THEN
        SELECT pg_catalog.string_agg(
            CASE 
                WHEN pg_catalog.strpos(trim(t), ' ') > 0 
                THEN '"' || trim(t) || '"'
                ELSE trim(t)
            END, 
            ' OR '
        )
        INTO v_clean_query
        FROM pg_catalog.unnest(p_terms) AS t
        WHERE trim(t) <> '';

        IF v_clean_query IS NOT NULL AND v_clean_query <> '' THEN
            v_tsquery := pg_catalog.websearch_to_tsquery('simple', v_clean_query);
            IF v_tsquery IS NOT NULL AND v_tsquery <> ''::pg_catalog.tsquery THEN
                v_has_search := true;
            END IF;
        END IF;
    END IF;

    RETURN QUERY
    SELECT 
        p.id,
        p.name,
        p.name_telugu,
        p.price_per_unit::numeric AS price_per_unit,
        p.unit,
        p.image,
        p.purity_score::numeric AS purity_score,
        p.last_scan_at,
        p.arbiter_status,
        p.category,
        p.acoustic_note,
        p.last_decision_id,
        p.available_quantity::numeric AS available_quantity,
        f.id AS farmer_id,
        f.name AS farmer_name,
        ad.metadata AS metadata,
        CASE 
            WHEN v_has_search THEN pg_catalog.ts_rank(p.search_vector, v_tsquery)
            ELSE 0.0::float4
        END AS rank_score,
        p.created_at
    FROM public.products p
    LEFT JOIN public.farmers f ON f.id = p.farmer_id
    LEFT JOIN public.arbiter_decisions ad ON ad.id = p.last_decision_id
    WHERE p.is_active = true
      -- Category filter
      AND (
          p_category IS NULL 
          OR p_category = 'All' 
          OR pg_catalog.lower(p.category) = pg_catalog.lower(p_category)
      )
      -- Full-Text Search condition (GIN index accelerated)
      AND (
          NOT v_has_search
          OR p.search_vector @@ v_tsquery
      )
      -- Bifurcated Pagination Filter:
      -- Keyset pagination strictly applied ONLY in Browse Mode (NOT v_has_search)
      -- when both cursor parameters are provided.
      -- In Search Mode (v_has_search), pagination is strictly offset/limit to prevent
      -- dropping high-relevance items whose created_at precedes the cursor.
      AND (
          v_has_search
          OR p_cursor_created_at IS NULL
          OR p_cursor_id IS NULL
          OR (p.created_at IS NOT NULL AND (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id))
      )
    -- Deterministic order: Relevance first when searching, strictly tie-broken by keyset tuple
    ORDER BY 
        CASE WHEN v_has_search THEN pg_catalog.ts_rank(p.search_vector, v_tsquery) ELSE 0.0 END DESC,
        p.created_at DESC, 
        p.id DESC
    LIMIT v_effective_limit
    OFFSET (
        CASE 
            WHEN NOT v_has_search AND p_cursor_created_at IS NOT NULL AND p_cursor_id IS NOT NULL THEN 0 
            ELSE v_effective_offset 
        END
    );
END;
$$;

-- ─── 6. Privilege Lockdown (Rule 3) ──────────────────────────────────────────
REVOKE ALL ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT, TIMESTAMPTZ, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT, TIMESTAMPTZ, UUID) TO service_role;

COMMENT ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT, TIMESTAMPTZ, UUID) IS
'W1-Core: Consolidated FTS product search on PostgreSQL GIN search_vector @@ websearch_to_tsquery with ts_rank scoring, bifurcated keyset/offset pagination, search_path = '''' hardening, and service_role security boundary.';
