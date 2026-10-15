-- ====================================================================
-- Jayeon OS: Indic Produce Localization & Telugu Search Backfill
-- Migration: 20261014030000_backfill_produce_name_telugu.sql
-- Mandate: Backfill name_telugu for core catalog produce, update search
-- vector trigger to include name_telugu, and create an index on name_telugu.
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

-- ─── 3. Update Full-Text Search Vector Trigger to Include name_telugu ────────
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
          AND table_name = 'products' 
          AND column_name = 'search_vector'
    ) THEN
        CREATE OR REPLACE FUNCTION public.products_search_vector_trigger() 
        RETURNS trigger 
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = public
        AS $func$
        BEGIN
            NEW.search_vector := to_tsvector(
                'simple', 
                coalesce(NEW.name, '') || ' ' || 
                coalesce(NEW.name_telugu, '') || ' ' || 
                coalesce(NEW.description, '') || ' ' || 
                coalesce(NEW.category, '')
            );
            RETURN NEW;
        END;
        $func$;

        DROP TRIGGER IF EXISTS trg_products_search_vector ON public.products;
        CREATE TRIGGER trg_products_search_vector 
        BEFORE INSERT OR UPDATE OF name, name_telugu, description, category ON public.products 
        FOR EACH ROW EXECUTE FUNCTION public.products_search_vector_trigger();

        -- Re-index existing products with updated search vector
        UPDATE public.products
        SET search_vector = to_tsvector(
            'simple',
            coalesce(name, '') || ' ' ||
            coalesce(name_telugu, '') || ' ' ||
            coalesce(description, '') || ' ' ||
            coalesce(category, '')
        );
    END IF;
END $$;
