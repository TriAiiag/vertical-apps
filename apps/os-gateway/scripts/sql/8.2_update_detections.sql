-- Migration: Update disease_detections to link to farmers table
-- 1. Add temporary column
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS v2_farmer_id UUID REFERENCES farmers(id) ON DELETE SET NULL;

-- 2. (Manual/Scripted step next) Migrate existing data from customers if they are actually farmers
-- For now, we allow both to exist.

-- 3. Update view to include farmer name from new table if v2_farmer_id is present
-- (Optional cleanup later)
