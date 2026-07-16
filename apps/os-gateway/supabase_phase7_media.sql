-- ==============================================================================
-- TRIAIIAG JAYEONE OS - PHASE 7: MARKETPLACE MEDIA PROMOTION
-- ==============================================================================

-- 1. Add Verification Images to Products for "Trust Story" display
ALTER TABLE products 
ADD COLUMN IF NOT EXISTS verification_images TEXT[] DEFAULT '{}';

-- 2. Index for Media Lookups
CREATE INDEX IF NOT EXISTS idx_products_verification ON products USING gin (verification_images);
