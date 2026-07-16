-- ===================================================================
-- JAYEONE OS: E-commerce Expert Upgrades (v19.0)
-- 
-- 1. Seed-to-Table Traceability (Trust Engine)
-- 2. Farmer Tipping (Direct Support)
-- ===================================================================

-- 1. Add Farmer Tipping to Orders
ALTER TABLE public.orders 
ADD COLUMN IF NOT EXISTS farmer_tip NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS verified_organic_bonus NUMERIC DEFAULT 0;

-- 2. Add Purity Badge and Traceability Metadata to Products
ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS purity_badge BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS total_verified_scans INT DEFAULT 0,
ADD COLUMN IF NOT EXISTS last_purity_score NUMERIC;

-- 3. Create a helper function to fetch traceability timeline
-- This pulls from the disease_detections table based on farmer and crop
CREATE OR REPLACE FUNCTION get_product_traceability(p_farmer_id UUID, p_crop TEXT)
RETURNS TABLE (
    scan_date TIMESTAMP WITH TIME ZONE,
    disease TEXT,
    confidence NUMERIC,
    image_url TEXT,
    is_healthy BOOLEAN
) 
LANGUAGE plpgsql AS $$
BEGIN
    RETURN QUERY
    SELECT 
        created_at as scan_date,
        disease,
        confidence,
        image_url,
        (disease = 'Healthy') as is_healthy
    FROM public.disease_detections
    WHERE farmer_id = p_farmer_id 
      AND (crop ILIKE '%' || p_crop || '%' OR p_crop ILIKE '%' || crop || '%')
    ORDER BY created_at DESC;
END;
$$;
