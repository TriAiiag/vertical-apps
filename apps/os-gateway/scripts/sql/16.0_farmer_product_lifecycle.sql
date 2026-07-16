-- Wave 2: Farmer Product Lifecycle Schema
-- Path: apps/os-gateway/scripts/sql/16.0_farmer_product_lifecycle.sql

-- 1. Update farmers table for preferences
ALTER TABLE farmers 
  ADD COLUMN IF NOT EXISTS auto_list_products BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS crop_planting_dates JSONB DEFAULT '{}';

-- 2. Enhance products table for lifecycle and ownership
-- Added source to track automated vs manual listing
-- Added farmer_id to link products to specific farm owners
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'manual' 
    CHECK (source IN ('manual', 'scan_auto')),
  ADD COLUMN IF NOT EXISTS media_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS media_stale_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES farmers(id);

-- 3. Create index for performance
CREATE INDEX IF NOT EXISTS idx_products_farmer_id ON products(farmer_id);
CREATE INDEX IF NOT EXISTS idx_products_is_active ON products(is_active);
