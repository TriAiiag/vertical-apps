-- ═══════════════════════════════════════════════════════════════════════════════
-- JAYEONE OS: Batch 2 Storage Migration
-- Purpose: Support permanent retrievable scouting images.
-- ═══════════════════════════════════════════════════════════════════════════════

-- 1. Add scouting_images column to the audit trail
ALTER TABLE arbiter_decisions 
  ADD COLUMN IF NOT EXISTS scouting_images text[];

-- 2. Add comment for clarity
COMMENT ON COLUMN arbiter_decisions.scouting_images IS 
  'Array of Supabase Storage paths for images/frames analyzed in this decision.';

-- 3. Update products table to hold the "Last Verified Photo" path
-- This will be used for the product card "trust signal" in the store.
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS last_verified_image_path text;

COMMENT ON COLUMN products.last_verified_image_path IS
  'Supabase Storage path for the most recent verified scouting image.';
