-- ==============================================================================
-- JAYEON OS — FORWARD-FIXING MIGRATION: HARDEN settle_payout_tcs FAST-FOLLOW
-- Migration: 20261015000000_harden_settle_payout_tcs_fast_follow.sql
-- ==============================================================================
-- Context: Post-PR #113 Condition 3 Fast-Follow database hardening.
-- Enhances settle_payout_tcs with:
--   1. Additional strict boundary guards:
--      - p_net_amount IS NULL OR p_net_amount < 0
--      - p_tcs_amount > p_gross_amount (TCS cannot exceed gross payout)
--   2. Explicit fail-loud check in Branch A concurrent insertion edge case:
--      - IF NOT FOUND THEN RAISE EXCEPTION ...
--   3. Preservation of all Branch A, B, C, D, E state machine properties.
--   4. Dynamic catalog introspection (Rule 2: Prevent Postgres Error 42725).
--   5. Full privilege revocation from PUBLIC, anon, authenticated (Rule 3).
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
          AND p.proname = 'settle_payout_tcs'
    LOOP
        EXECUTE format('DROP FUNCTION public.settle_payout_tcs(%s);', r.args);
    END LOOP;
END $$;

-- ─── 2. Production Function Definition ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.settle_payout_tcs(
    p_payout_id UUID,
    p_gross_amount BIGINT,
    p_tcs_amount BIGINT,
    p_net_amount BIGINT,
    p_cumulative_turnover BIGINT,
    p_financial_year TEXT,
    p_financial_quarter TEXT,
    p_rate_applied NUMERIC(5,4),
    p_pan_provided BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_payout public.payouts;
    v_tcs_row_id UUID;
    v_authoritative_turnover BIGINT;
    v_authoritative_tcs BIGINT;
    v_authoritative_net BIGINT;
    v_settled_tcs BIGINT;
    v_settled_net BIGINT;
    v_settled_turnover BIGINT;
    v_is_replayed BOOLEAN := false;
BEGIN
    -- 1. Input Validation & Integrity Assertions
    IF p_payout_id IS NULL THEN
        RAISE EXCEPTION 'settle_payout_tcs: p_payout_id cannot be NULL';
    END IF;

    IF p_cumulative_turnover IS NULL OR p_cumulative_turnover < 0 THEN
        RAISE EXCEPTION 'settle_payout_tcs: p_cumulative_turnover must be non-null and >= 0 (got %)', p_cumulative_turnover;
    END IF;

    IF p_gross_amount IS NULL OR p_gross_amount < 0 THEN
        RAISE EXCEPTION 'settle_payout_tcs: p_gross_amount must be non-null and >= 0 (got %)', p_gross_amount;
    END IF;

    IF p_tcs_amount IS NULL OR p_tcs_amount < 0 THEN
        RAISE EXCEPTION 'settle_payout_tcs: p_tcs_amount must be non-null and >= 0 (got %)', p_tcs_amount;
    END IF;

    IF p_net_amount IS NULL OR p_net_amount < 0 THEN
        RAISE EXCEPTION 'settle_payout_tcs: p_net_amount must be non-null and >= 0 (got %)', p_net_amount;
    END IF;

    IF p_tcs_amount > p_gross_amount THEN
        RAISE EXCEPTION 'settle_payout_tcs: p_tcs_amount (%) cannot exceed p_gross_amount (%)', p_tcs_amount, p_gross_amount;
    END IF;

    -- 2. Lock Payout Row Exclusively
    SELECT * INTO v_payout FROM public.payouts
    WHERE id = p_payout_id
    FOR UPDATE;

    IF v_payout.id IS NULL THEN
        RAISE EXCEPTION 'settle_payout_tcs: payout % not found', p_payout_id;
    END IF;

    -- 3. Double-Disbursement & Financial Conservation Guards
    IF p_gross_amount <> v_payout.amount THEN
        RAISE EXCEPTION 'settle_payout_tcs: gross amount % does not match payout amount %', p_gross_amount, v_payout.amount;
    END IF;

    IF p_net_amount <> (v_payout.amount - p_tcs_amount) THEN
        RAISE EXCEPTION 'settle_payout_tcs: net amount % does not balance with gross % and tcs %', p_net_amount, v_payout.amount, p_tcs_amount;
    END IF;

    -- 4. Idempotency Gate 1: Already settled -> replay no-op
    IF v_payout.status = 'PROCESSED' THEN
        RETURN jsonb_build_object(
            'replayed', true,
            'payout_id', p_payout_id,
            'tcs_deducted', COALESCE(v_payout.tcs_amount, 0),
            'net_amount', COALESCE(v_payout.net_amount, v_payout.amount)
        );
    END IF;

    -- 5. Check if an audit row ALREADY exists (crashed legacy run or replay)
    SELECT cumulative_turnover, tcs_amount, net_payout
      INTO v_authoritative_turnover, v_authoritative_tcs, v_authoritative_net
    FROM public.tcs_remittance_log
    WHERE payout_id = p_payout_id::text;

    IF v_authoritative_turnover IS NOT NULL OR v_authoritative_tcs IS NOT NULL THEN
        -- Branch D: Replay recovery path. An audit row already exists in tcs_remittance_log.
        -- Its values are authoritative. Self-healing absolute set.
        v_settled_tcs := COALESCE(v_authoritative_tcs, 0);
        v_settled_net := COALESCE(v_authoritative_net, v_payout.amount - v_settled_tcs);
        v_settled_turnover := COALESCE(v_authoritative_turnover, p_cumulative_turnover);
        v_is_replayed := true;

        UPDATE public.farmers
        SET cumulative_turnover = v_settled_turnover
        WHERE id = v_payout.farmer_id;

    ELSIF p_tcs_amount > 0 THEN
        -- Branch A: Fresh settle with TCS > 0
        INSERT INTO public.tcs_remittance_log (
            farmer_id, payout_id, tcs_amount, gross_amount,
            net_payout, cumulative_turnover,
            financial_year, financial_quarter,
            rate_applied, pan_provided
        )
        VALUES (
            v_payout.farmer_id, p_payout_id::text, p_tcs_amount, p_gross_amount,
            p_net_amount, p_cumulative_turnover,
            p_financial_year, p_financial_quarter,
            p_rate_applied, p_pan_provided
        )
        ON CONFLICT (payout_id) WHERE payout_id IS NOT NULL DO NOTHING
        RETURNING id INTO v_tcs_row_id;

        IF v_tcs_row_id IS NOT NULL THEN
            -- Fresh insert succeeded
            v_settled_tcs := p_tcs_amount;
            v_settled_net := p_net_amount;
            v_settled_turnover := p_cumulative_turnover;
        ELSE
            -- Concurrency edge case: audit row was inserted concurrently
            SELECT cumulative_turnover, tcs_amount, net_payout
              INTO v_authoritative_turnover, v_authoritative_tcs, v_authoritative_net
            FROM public.tcs_remittance_log
            WHERE payout_id = p_payout_id::text;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'settle_payout_tcs: concurrent audit row insertion conflict but row not found for payout %', p_payout_id;
            END IF;

            v_settled_tcs := COALESCE(v_authoritative_tcs, 0);
            v_settled_net := COALESCE(v_authoritative_net, v_payout.amount - v_settled_tcs);
            v_settled_turnover := COALESCE(v_authoritative_turnover, p_cumulative_turnover);
            v_is_replayed := true;
        END IF;

        UPDATE public.farmers
        SET cumulative_turnover = v_settled_turnover
        WHERE id = v_payout.farmer_id;

    ELSE
        -- Branch B (Fresh zero-TCS settle) & Branch E (Replay of crashed zero-TCS):
        -- Zero-TCS items (smallholder farmers < ₹50L) NEVER write an audit row.
        -- Caller-computed values are authoritative.
        v_settled_tcs := 0;
        v_settled_net := p_net_amount;
        v_settled_turnover := p_cumulative_turnover;

        UPDATE public.farmers
        SET cumulative_turnover = v_settled_turnover
        WHERE id = v_payout.farmer_id;
    END IF;

    -- 6. Atomically Mark Payout as PROCESSED
    UPDATE public.payouts
    SET status = 'PROCESSED',
        tcs_amount = v_settled_tcs,
        net_amount = v_settled_net,
        processed_at = NOW(),
        updated_at = NOW(),
        error_message = NULL
    WHERE id = p_payout_id;

    RETURN jsonb_build_object(
        'replayed', v_is_replayed,
        'payout_id', p_payout_id,
        'tcs_deducted', v_settled_tcs,
        'net_amount', v_settled_net
    );
END;
$$;

-- ─── 3. Privilege Lockdown (PostgreSQL Privilege Inheritance Law) ───────────
REVOKE EXECUTE ON FUNCTION public.settle_payout_tcs(
    UUID, BIGINT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, NUMERIC(5,4), BOOLEAN
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.settle_payout_tcs(
    UUID, BIGINT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, NUMERIC(5,4), BOOLEAN
) TO service_role;

-- ─── 3b. Table Constraint Hardening: cumulative_turnover NOT NULL (R-b Rider / C5) ───
UPDATE public.tcs_remittance_log
SET cumulative_turnover = 0
WHERE cumulative_turnover IS NULL;

ALTER TABLE public.tcs_remittance_log
ALTER COLUMN cumulative_turnover SET NOT NULL;

-- ─── 4. Level 4 Parameterized Public Product Search RPC (Zero PostgREST Injection / C2) ───
-- Safely accepts bound query parameters (p_terms TEXT[]), searches across English name,
-- Telugu name, and farmer name via unnest. Caps limit to 100, eliminates PostgREST URL concatenation.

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
        p.purity_score,
        p.last_scan_at,
        p.arbiter_status,
        p.category,
        p.acoustic_note,
        p.last_decision_id,
        p.available_quantity,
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
    ORDER BY p.created_at DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
    OFFSET GREATEST(p_offset, 0);
END;
$$;

-- ─── 5. Privilege Lockdown (C1: Zero Anon/Authenticated RLS Bypass) ───────────
REVOKE EXECUTE ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT) TO service_role;

