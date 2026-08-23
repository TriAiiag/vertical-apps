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

        CREATE INDEX IF NOT EXISTS idx_products_search_vector ON public.products USING GIN (search_vector);
    END IF;
END $$;
