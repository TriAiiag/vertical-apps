-- ====================================================================
-- Jayeon OS: Indic Produce Localization & Telugu Search Backfill
-- Migration: 20261014030000_backfill_produce_name_telugu.sql
-- Mandate: Backfill name_telugu for core catalog produce, update search
-- vector trigger/generated column to include name_telugu, and index name_telugu.
-- ====================================================================

-- ─── 1. Backfill Canonical Telugu Produce Names ──────────────────────────────
UPDATE public.products SET name_telugu = 'టమాటా' WHERE (name ILIKE '%tomato%' OR name ILIKE '%టమాట%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'ఉల్లిపాయ' WHERE (name ILIKE '%onion%' OR name ILIKE '%ఉల్లి%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'వంకాయ' WHERE (name ILIKE '%brinjal%' OR name ILIKE '%eggplant%' OR name ILIKE '%వంకాయ%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'బంగాళాదుంప' WHERE (name ILIKE '%potato%' OR name ILIKE '%aloo%' OR name ILIKE '%బంగాళ%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'మిర్చి' WHERE (name ILIKE '%chilli%' OR name ILIKE '%chili%' OR name ILIKE '%mirchi%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'కొత్తిమీర' WHERE (name ILIKE '%coriander%' OR name ILIKE '%kothimeera%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'పాలకూర' WHERE (name ILIKE '%spinach%' OR name ILIKE '%palak%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'బెండకాయ' WHERE (name ILIKE '%okra%' OR name ILIKE '%bhindi%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'క్యారెట్' WHERE (name ILIKE '%carrot%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'మునగకాయ' WHERE (name ILIKE '%drumstick%' OR name ILIKE '%moringa%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'అరటిపండు' WHERE (name ILIKE '%banana%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'జామకాయ' WHERE (name ILIKE '%guava%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'పసుపు' WHERE (name ILIKE '%turmeric%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'వేరుశెనగ' WHERE (name ILIKE '%groundnut%' OR name ILIKE '%peanut%') AND (name_telugu IS NULL OR name_telugu = '');
UPDATE public.products SET name_telugu = 'బెల్లం' WHERE (name ILIKE '%jaggery%') AND (name_telugu IS NULL OR name_telugu = '');

-- ─── 2. Performance Index on name_telugu ─────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_products_name_telugu ON public.products(name_telugu);

-- ─── 3. Topology-Converging search_vector Definition (Directive W-0) ─────────
-- Ensures search_vector is a STORED generated column indexing name, name_telugu,
-- description, and category. Replaces the legacy trigger and WHERE-less UPDATE
-- with engine-level generation (safeupdate-clean and generated-column-clean).
DO $$
DECLARE
    v_attgenerated "char";
    v_col_exists boolean;
BEGIN
    -- Drop legacy trigger & function if they linger
    DROP TRIGGER IF EXISTS trg_products_search_vector ON public.products;
    DROP FUNCTION IF EXISTS public.products_search_vector_trigger();

    SELECT EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.products'::regclass
          AND attname = 'search_vector'
          AND NOT attisdropped
    ) INTO v_col_exists;

    IF v_col_exists THEN
        SELECT attgenerated INTO v_attgenerated
        FROM pg_attribute
        WHERE attrelid = 'public.products'::regclass
          AND attname = 'search_vector'
          AND NOT attisdropped;

        -- If plain column (not generated), drop to re-create as GENERATED ALWAYS STORED
        IF v_attgenerated IS NULL OR v_attgenerated = '' OR v_attgenerated = ' ' THEN
            ALTER TABLE public.products DROP COLUMN search_vector CASCADE;
            v_col_exists := false;
        END IF;
    END IF;

    IF NOT v_col_exists THEN
        ALTER TABLE public.products ADD COLUMN search_vector tsvector 
            GENERATED ALWAYS AS (
                to_tsvector('simple', 
                    coalesce(name, '') || ' ' || 
                    coalesce(name_telugu, '') || ' ' || 
                    coalesce(description, '') || ' ' || 
                    coalesce(category, '')
                )
            ) STORED;
    END IF;

    CREATE INDEX IF NOT EXISTS idx_products_search_vector ON public.products USING GIN (search_vector);
END $$;
