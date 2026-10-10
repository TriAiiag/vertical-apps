-- Batch A: Data Truth Pass - P0 Fabrication Purge

-- 1. Deactivate chaos/test rows inserted by the simulation app
UPDATE public.products 
SET is_active = false 
WHERE farmer_id IN (
  SELECT id FROM public.farmers WHERE name ILIKE '%Sim%' OR name ILIKE '%Test%'
);

UPDATE public.products
SET is_active = false
WHERE name ILIKE '%Chaos%' 
   OR name ~ '[0-9]{10,}';

-- 2. Fix the prod schema drift: default is_active to false to prevent auto-publishing garbage
ALTER TABLE public.products ALTER COLUMN is_active SET DEFAULT false;

-- 3. De-duplicate remaining active products (keep only the newest one per name)
WITH duplicate_products AS (
    SELECT id,
           ROW_NUMBER() OVER(PARTITION BY name ORDER BY created_at DESC) as row_num
    FROM public.products
    WHERE is_active = true
)
UPDATE public.products
SET is_active = false
WHERE id IN (
    SELECT id FROM duplicate_products WHERE row_num > 1
);

-- 4. Delete chaos rows and test farmers to fix the landing page stats
DELETE FROM public.products WHERE name ILIKE '%Chaos%' OR name ~ '[0-9]{10,}';
DELETE FROM public.products WHERE farmer_id IN (SELECT id FROM public.farmers WHERE name ILIKE '%Sim%' OR name ILIKE '%Test%');
DELETE FROM public.farmers WHERE name ILIKE '%Sim%' OR name ILIKE '%Test%';

-- 5. Fix the farmers-table RLS hole (public needs to see farmer names for products)
DROP POLICY IF EXISTS "Public can view active farmers" ON public.farmers;
CREATE POLICY "Public can view active farmers" ON public.farmers
    FOR SELECT USING (true);

-- 6. Fix account retention loop (customer_id + RLS)
CREATE OR REPLACE FUNCTION public.get_my_customer_id()
RETURNS UUID AS $$
  SELECT id FROM public.customers WHERE user_id = auth.uid() LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER;

DROP POLICY IF EXISTS "Customer reads own orders" ON public.orders;
CREATE POLICY "Customer reads own orders" ON public.orders
    FOR SELECT USING (
        customer_id = public.get_my_customer_id()
    );

