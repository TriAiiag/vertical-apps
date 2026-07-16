-- Jayeone OS: Production Hardening Fixes (v33.0)
-- 1. Add Unique Constraint to Products (Prevents duplicate listings during auto-upsert)
ALTER TABLE products 
DROP CONSTRAINT IF EXISTS unique_farmer_product;

ALTER TABLE products 
ADD CONSTRAINT unique_farmer_product UNIQUE (farmer_id, name);

-- 2. Add Dedicated Image Column (Syncs with Arbiter auto-listing code)
-- The code writes to 'image' but the original schema used 'image_url' or 'last_verified_image_path'.
ALTER TABLE products 
ADD COLUMN IF NOT EXISTS image TEXT;

COMMENT ON COLUMN products.image IS 'The primary verified image for the marketplace, populated automatically by the Arbiter.';
