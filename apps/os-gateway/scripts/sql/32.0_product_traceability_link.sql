-- 🛡️ Phase 9A: Traceability Linkage
-- Adds a foreign key to the products table to link it to the latest verified Arbiter decision.
-- This allows the marketplace to show real proof-of-purity images and reports.

ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS last_decision_id UUID REFERENCES public.arbiter_decisions(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.products.last_decision_id IS 'Link to the latest verified Arbiter decision for this product listing.';

-- Update the existing products to link to their latest decision if possible
-- (Optional cleanup step)
UPDATE public.products p
SET last_decision_id = (
    SELECT id 
    FROM public.arbiter_decisions ad 
    WHERE ad.farmer_id = p.farmer_id::text 
      AND ad.crop_name = p.name
      AND ad.final_status IN ('MONITOR', 'SAFE')
    ORDER BY ad.created_at DESC
    LIMIT 1
)
WHERE last_decision_id IS NULL;
