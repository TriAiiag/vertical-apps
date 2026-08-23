-- 61.0 Products: Safe column rename unit_type → unit
ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'kg',
    ADD COLUMN IF NOT EXISTS unit_type TEXT DEFAULT 'kg';

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'unit_type'
    ) THEN
        UPDATE public.products
        SET unit = COALESCE(unit, unit_type, 'kg')
        WHERE unit IS NULL;
    END IF;
END $$;

UPDATE public.products
SET unit = 'kg'
WHERE unit IS NULL;

ALTER TABLE public.products
    ALTER COLUMN unit SET DEFAULT 'kg';

CREATE OR REPLACE FUNCTION public.update_products_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector := to_tsvector('english',
        coalesce(NEW.name, '') || ' ' ||
        coalesce(NEW.unit, '') || ' ' ||
        coalesce(NEW.category, '') || ' ' ||
        coalesce(NEW.acoustic_note, '')
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
