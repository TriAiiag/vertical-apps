-- Jayeon OS: Fulltext Search (v59.0 promoted to CI migration)
-- Timestamp: 2026-08-18

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = 'products'
    ) THEN
        ALTER TABLE public.products ADD COLUMN IF NOT EXISTS search_vector tsvector;

        -- r241 repair: prod's search_vector is a STORED GENERATED column
        -- (to_tsvector over name||name_telugu||description||category, off-book).
        -- Generated columns cannot be UPDATEd and need no trigger. Only run the
        -- legacy backfill+trigger path when the column is NOT generated (fresh
        -- installs); on prod we keep the richer generated expression untouched.
        IF NOT EXISTS (
            SELECT 1 FROM pg_attribute a
            WHERE a.attrelid = 'public.products'::regclass
              AND a.attname = 'search_vector'
              AND a.attgenerated <> '' AND NOT a.attisdropped
        ) THEN
        UPDATE public.products 
        SET search_vector = to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, '') || ' ' || coalesce(category, ''))
        WHERE search_vector IS NULL;

        CREATE OR REPLACE FUNCTION public.products_search_vector_trigger() 
        RETURNS trigger 
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = public
        AS $func$
        BEGIN
            NEW.search_vector := to_tsvector('simple', coalesce(NEW.name, '') || ' ' || coalesce(NEW.description, '') || ' ' || coalesce(NEW.category, ''));
            RETURN NEW;
        END;
        $func$;

        DROP TRIGGER IF EXISTS trg_products_search_vector ON public.products;
        CREATE TRIGGER trg_products_search_vector 
        BEFORE INSERT OR UPDATE OF name, description, category ON public.products 
        FOR EACH ROW EXECUTE FUNCTION public.products_search_vector_trigger();

        END IF;  -- end not-generated guard (r241)

        -- Index is valid for BOTH generated and trigger-maintained columns (r241: moved out of the guard).
        CREATE INDEX IF NOT EXISTS idx_products_search_vector ON public.products USING GIN (search_vector);
    END IF;
END $$;
