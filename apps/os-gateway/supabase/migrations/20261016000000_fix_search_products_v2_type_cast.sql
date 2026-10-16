-- ==============================================================================
-- JAYEON OS — FORWARD-FIXING MIGRATION: DIRECTIVE W-1 (RPC TYPE CAST FIX & TIEBREAKER)
-- Migration: 20261016000000_fix_search_products_v2_type_cast.sql
-- ==============================================================================
-- Mandate:
--   1. Fix PostgreSQL Error 42804 (Returned type integer does not match expected
--      type numeric) by casting p.purity_score::numeric and p.available_quantity::numeric.
--   2. Add deterministic pagination tiebreaker (ORDER BY p.created_at DESC, p.id DESC)
--      eliminating duplicate and omitted products during pagination walks (F-2).
--   3. Dynamic catalog introspection (Rule 2: Prevent Postgres Error 42725).
--   4. Full privilege revocation from PUBLIC, anon, authenticated (Rule 3).
-- ==============================================================================

-- ─── 1. Dynamic Catalog Introspection (Prevent Postgres Error 42725) ────────
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid, pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'search_products_v2'
    LOOP
        EXECUTE format('DROP FUNCTION public.search_products_v2(%s);', r.args);
    END LOOP;
END $$;

-- ─── 2. Hardened Parameterized Search Function ──────────────────────────────
CREATE OR REPLACE FUNCTION public.search_products_v2(
    p_terms TEXT[] DEFAULT NULL,
    p_category TEXT DEFAULT NULL,
    p_limit INT DEFAULT 16,
    p_offset INT DEFAULT 0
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
    metadata JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        p.id,
        p.name,
        p.name_telugu,
        p.price_per_unit,
        p.unit,
        p.image,
        -- Topology-portable casts: eliminates SQLSTATE 42804 when live table is integer
        p.purity_score::numeric AS purity_score,
        p.last_scan_at,
        p.arbiter_status,
        p.category,
        p.acoustic_note,
        p.last_decision_id,
        p.available_quantity::numeric AS available_quantity,
        f.id AS farmer_id,
        f.name AS farmer_name,
        ad.metadata AS metadata
    FROM public.products p
    LEFT JOIN public.farmers f ON f.id = p.farmer_id
    LEFT JOIN public.arbiter_decisions ad ON ad.id = p.last_decision_id
    WHERE p.is_active = true
      AND (
          p_category IS NULL 
          OR p_category = 'All' 
          OR LOWER(p.category) = LOWER(p_category)
      )
      AND (
          p_terms IS NULL 
          OR array_length(p_terms, 1) IS NULL
          OR array_length(p_terms, 1) = 0
          OR EXISTS (
              SELECT 1 FROM unnest(p_terms) AS t
              WHERE TRIM(t) <> '' AND (
                  p.name ILIKE ('%' || TRIM(t) || '%')
                  OR (p.name_telugu IS NOT NULL AND p.name_telugu ILIKE ('%' || TRIM(t) || '%'))
                  OR (f.name IS NOT NULL AND f.name ILIKE ('%' || TRIM(t) || '%'))
              )
          )
      )
    -- Deterministic tiebreaker fixes pagination duplicates & omissions under identical timestamps
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
    OFFSET GREATEST(p_offset, 0);
END;
$$;

-- ─── 3. Privilege Lockdown (C1: Zero Anon/Authenticated RLS Bypass) ───────────
REVOKE EXECUTE ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT) TO service_role;
