-- Jayeone OS: Missing Schema Columns (v42.0)
-- These columns are referenced in production code but were never formally migrated.
-- They may already exist in the live Supabase database (added via SQL editor),
-- but this migration file ensures they are tracked in version control.

-- 1. arbiter_decisions: location columns for geo-tracing
--    Referenced by: /api/public/products/route.ts (join query)
ALTER TABLE arbiter_decisions
    ADD COLUMN IF NOT EXISTS location_lat NUMERIC(10, 7),
    ADD COLUMN IF NOT EXISTS location_lng NUMERIC(10, 7),
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 2. products: market_grade for tiered quality display
--    Referenced by: /api/products/create, /api/products/activate,
--                   store/page.tsx, store/[id]/page.tsx, store/receipt/[id]/page.tsx
ALTER TABLE products
    ADD COLUMN IF NOT EXISTS market_grade TEXT DEFAULT 'B';

COMMENT ON COLUMN arbiter_decisions.location_lat IS 'GPS latitude of the farm at scan time.';
COMMENT ON COLUMN arbiter_decisions.location_lng IS 'GPS longitude of the farm at scan time.';
COMMENT ON COLUMN arbiter_decisions.metadata IS 'Structured scan metadata used by public evidence surfaces.';
COMMENT ON COLUMN products.market_grade IS 'AI-assigned quality tier (A/B/C) from the most recent Arbiter scan.';
