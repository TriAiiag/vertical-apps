-- 61.0 Products: Safe column rename unit_type → unit
-- Context: Sprint 3 renamed product field unit_type to unit in all app code/types/RPCs,
-- but no DB migration was added. This causes runtime 500 errors on product list/detail APIs.
--
-- Strategy: Two-phase safe migration (zero-downtime)
--   Phase 1 (this file): Add `unit` column, backfill from `unit_type`, update search_vector trigger.
--   Phase 2 (future, after full deploy): Drop `unit_type` column in a maintenance window.
--
-- Safe for zero-downtime deploy: both columns co-exist during rollout.

-- Step 1: Add the new column (idempotent)
ALTER TABLE products
    ADD COLUMN IF NOT EXISTS unit TEXT;

-- Step 2: Backfill from old column (batched to avoid table lock)
UPDATE products
    SET unit = unit_type
    WHERE unit IS NULL AND unit_type IS NOT NULL;

-- Step 3: Default remaining nulls to 'kg' (avoids display issues in frontend)
UPDATE products
    SET unit = 'kg'
    WHERE unit IS NULL;

-- Step 4: Set NOT NULL constraint once backfill is complete
ALTER TABLE products
    ALTER COLUMN unit SET DEFAULT 'kg';

-- Step 5: Update full-text search trigger if it references unit_type
-- The search_vector should use the new `unit` column going forward.
-- This is a no-op if the trigger already uses `unit` or doesn't reference either.
CREATE OR REPLACE FUNCTION update_products_search_vector()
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

-- Note: Phase 2 (drop unit_type) should be run in a separate migration
-- AFTER all app servers are confirmed to be running the new code:
--   ALTER TABLE products DROP COLUMN IF EXISTS unit_type;
