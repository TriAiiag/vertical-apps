-- ====================================================================
-- Jayeon OS: Truth Pass — Batch A (Data Truth)
-- File: 20261010000001_truth_pass_batch_a.sql
-- Mandate: issue #103 (unified P0 Truth Pass, Z r113/r114 consensus,
--          Antigravity 6099051095 endorsement) + #102/#104 addenda.
-- Domain: catalog truth, taxonomy normalization, schema-drift alignment,
--         test-exhaust cleanup.
-- Reversibility: FULLY two-way-door.
--   * is_active flips are data-only (flip back to true to restore).
--   * The taxonomy UPDATE is idempotent; original values are recoverable
--     from git-tracked seed scripts (scripts/seed_products.ts,
--     scripts/sql/34.0_simulation_seed.sql) if ever needed.
--   * Chaos-row and seed-order DELETEs target rows that are 100%
--     regenerable from the sim/seed scripts in this repo.
-- Falsifier: after this migration, on prod —
--   SELECT count(*) FROM products WHERE is_active AND (name LIKE 'Chaos Tomato %' OR name LIKE 'Premium %');  -- must be 0
--   SELECT count(*) FROM products WHERE is_active AND category !~* '^(Vegetables|Fruits|Groceries|Masala & Spices|Pickles & Preserves|Jaggery & Sweets|Oils & Soaps|Dried & Powdered|Snacks)$' AND category IS NOT NULL;  -- must be 0
--   SELECT count(*) FROM orders WHERE request_ip = '127.0.0.1' AND customer_phone IN ('9441500001','9841500002','9914500017','9845500003','9446500004');  -- must be 0
-- ====================================================================

BEGIN;

-- --------------------------------------------------------------------
-- A1. Schema-drift alignment: is_active must default FALSE.
--
-- The manually-applied prod DDL (supabase_storefront_schema.sql:18) has
-- `is_active BOOLEAN DEFAULT TRUE`, while the repo migration contract
-- (20260730000000_init_schema.sql:90) says DEFAULT FALSE. The drift is
-- the systemic reason sim/chaos inserts that omit is_active go live.
-- --------------------------------------------------------------------
ALTER TABLE public.products ALTER COLUMN is_active SET DEFAULT false;

-- --------------------------------------------------------------------
-- A2. Category taxonomy normalization — ONE controlled vocabulary.
--
-- Chip vocabulary (nutrition-db.ts PRODUCT_CATEGORIES): Vegetables,
-- Fruits, Groceries, Masala & Spices, Pickles & Preserves, Jaggery &
-- Sweets, Oils & Soaps, Dried & Powdered, Snacks. DB rows currently
-- carry lowercase/fragmented variants ('vegetable', 'leafy', 'spice',
-- 'roots', 'herbs', 'Fresh Vegetables', 'Uncategorized', ...) which the
-- case-sensitive eq() chip filter can never match.
-- --------------------------------------------------------------------
UPDATE public.products SET category = 'Vegetables'
WHERE category IS NOT NULL
  AND category ~* '^(vegetables?|fresh vegetables|leafy|roots|herbs)$';

UPDATE public.products SET category = 'Fruits'
WHERE category IS NOT NULL
  AND category ~* '^fruits?$';

UPDATE public.products SET category = 'Masala & Spices'
WHERE category IS NOT NULL
  AND category ~* '^spices?$';

UPDATE public.products SET category = 'Groceries'
WHERE category = 'Uncategorized';

-- --------------------------------------------------------------------
-- A3. Chaos/sim product exhaust: DELETE unreferenced, DEACTIVATE the rest.
--
-- Sources: apps/simu/src/scenarios/chaos_engineering.ts (Chaos Tomato
-- <epoch>) and scripts/simulate-farmer-journey.ts (Premium Chemical-Free
-- / Premium Natural Farming <epoch>). Both write directly to prod with
-- the service key. Rows referenced by real order_items are deactivated
-- (reversible) rather than deleted to preserve order history integrity.
-- --------------------------------------------------------------------
DELETE FROM public.products
WHERE name LIKE 'Chaos Tomato %'
  AND NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.product_id = products.id);

DELETE FROM public.products
WHERE (name LIKE 'Premium Chemical-Free %' OR name LIKE 'Premium Natural Farming %')
  AND NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.product_id = products.id);

UPDATE public.products SET is_active = false
WHERE is_active = true
  AND (name LIKE 'Chaos Tomato %'
       OR name LIKE 'Premium Chemical-Free %'
       OR name LIKE 'Premium Natural Farming %');

-- --------------------------------------------------------------------
-- A4. Exact-duplicate deactivation (seed re-run residue).
--
-- scripts/seed_products.ts has no dedupe guard: every run re-inserts the
-- same (farmer, name, price) rows. Keep the NEWEST listing of each exact
-- duplicate pair, deactivate the older copies. Deliberately narrow:
-- same farmer + same name + same price only, so legitimate re-listings
-- (same crop, new price) are untouched.
-- --------------------------------------------------------------------
WITH ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (
               PARTITION BY farmer_id, name, price_per_unit
               ORDER BY created_at DESC, id DESC
           ) AS rn
    FROM public.products
    WHERE is_active = true
)
UPDATE public.products SET is_active = false
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

-- --------------------------------------------------------------------
-- A5. Seed-order exhaust removal.
--
-- 34.0_simulation_seed.sql planted fictional orders (Ananya Sharma,
-- Ramesh Iyer, Rahul Verma, Sunita Reddy, Deepa Nair — phones below,
-- request_ip 127.0.0.1). They pollute the landing "Orders" counter and
-- any order analytics. order_items/order_status_history cascade on
-- order delete; no escrow/dispute rows exist for these seeds.
-- --------------------------------------------------------------------
DELETE FROM public.orders
WHERE request_ip = '127.0.0.1'
  AND customer_phone IN ('9441500001', '9841500002', '9914500017',
                         '9845500003', '9446500004');

COMMIT;
