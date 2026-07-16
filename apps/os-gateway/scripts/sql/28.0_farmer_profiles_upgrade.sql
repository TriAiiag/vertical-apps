-- 🛡️ Phase 4A: Dynamic GPS Verification
-- Adds metadata to farmers to allow for variable-size farm bounding boxes.

ALTER TABLE farmers 
ADD COLUMN IF NOT EXISTS farm_size_acres NUMERIC(10, 2) DEFAULT 1.0,
ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT true; -- Ensure it exists

COMMENT ON COLUMN farmers.farm_size_acres IS 'Size of the farm in acres. Used to calculate dynamic GPS bounding box for verification.';
