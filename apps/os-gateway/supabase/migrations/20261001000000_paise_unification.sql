-- PHASE 0a (issue #65, audit row T0-2) — integer-paise unification,
-- one-time data rescale. Arbiter-approved via chat directive 2026-10-01
-- ("proceed with your suggestions"), P6-transcribed in the PR body.
--
-- CONTEXT. products.price_per_unit has been written in TWO units:
--   * farmer form (app/farmer/add-product-form.tsx): PAISE (×100 at write)
--   * admin form (app/admin/add-product-form.tsx): RUPEES (raw)
--   * simulate-tick cron: RUPEES (base prices 30–140)
-- Refund/release/digest/TCS consumers all read PAISE; the charge layer
-- multiplied by 100 assuming RUPEES. The code halves of the split-brain are
-- fixed in this PR; this migration rescales the rupee-magnitude DATA rows
-- so the whole table speaks integer paise.
--
-- HEURISTIC + RISK (pre-launch, disclosed):
--   * Rows attributable to the admin form carry farmer_id = 'tenant_1_jayeone'
--     (the form's hardcoded tenant). Rows from the simulation carry
--     source = 'simulation'. Both are unambiguously rupee-magnitude.
--   * A third guard catches stragglers: price_per_unit < 1000 (below ₹10)
--     is implausible for listed produce but exactly where rupee-magnitude
--     seed rows (₹30–₹140) live. A farmer-authored ₹5 item (500 paise) would
--     be caught by this guard and double-scaled — ACCEPTED pre-launch risk;
--     the post-migration verification SELECT below makes any victim visible.
--
-- POST-MIGRATION VERIFICATION (run + eyeball before closing the PR):
--   SELECT count(*) FROM products WHERE price_per_unit < 1000;          -- expect 0
--   SELECT min(price_per_unit), max(price_per_unit) FROM products;      -- sane band 1000..500000
--   SELECT count(*) FROM products WHERE price_per_unit % 100 = 0;       -- informational

BEGIN;

-- 1a. products.original_price FIRST (same predicates; price_per_unit is
--     still rupee-magnitude here so the straggler guard sees pre-scale values).
UPDATE products
SET original_price = original_price * 100
WHERE original_price IS NOT NULL
  AND (farmer_id = 'tenant_1_jayeone'
       OR source = 'simulation'
       OR price_per_unit < 1000);

-- 1b. products.price_per_unit: rescale rupee-magnitude rows to paise.
UPDATE products
SET price_per_unit = price_per_unit * 100
WHERE farmer_id = 'tenant_1_jayeone'
   OR source = 'simulation'
   OR price_per_unit < 1000;

-- 2. coupons: fixed-value discounts and minimum order values move to paise.
--    (percentage discount_value is a rate 0-100 and is deliberately NOT
--    touched; schema CHECK is discount_type IN ('percentage','fixed').)
UPDATE coupons
SET discount_value = discount_value * 100
WHERE discount_type = 'fixed';

UPDATE coupons
SET min_order_value = min_order_value * 100
WHERE min_order_value IS NOT NULL
  AND min_order_value > 0;

COMMIT;

-- 3. OPTIONAL — historical TEST orders (rupee-magnitude from the admin/sim
--    era). Pre-launch there are no customer-facing statements, so the safe
--    default is LEAVE THEM (they will display 100x-low until they age out).
--    If the Arbiter prefers a clean slate for launch metrics, run the block
--    below manually (it is intentionally NOT executed here):
--
--    BEGIN;
--    DELETE FROM order_items;
--    DELETE FROM escrow_ledger;
--    DELETE FROM orders;
--    COMMIT;
