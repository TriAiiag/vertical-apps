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
-- HEURISTIC + RISK (pre-launch, disclosed; B-2 hardened in this fix commit):
--   * Rows attributable to the admin form carry farmer_id = 'tenant_1_jayeone'
--     (the form's hardcoded tenant; compared portably via ::text because the
--     chain schema types farmer_id as UUID while the live DB accepts the slug).
--     Rows from the simulation carry source = 'simulation'. Both are
--     unambiguously rupee-magnitude.
--   * A third guard catches stragglers: price_per_unit < 1000 (below ₹10)
--     is implausible for listed produce but exactly where rupee-magnitude
--     seed rows (₹30–₹140) live. A farmer-authored ₹5 item (500 paise) would
--     be caught by this guard and double-scaled — M-3 BOUNDARY: any value in
--     [1, 999] paise is classified as rupee-magnitude by design; the audit
--     table below now makes every such classification precisely reversible.
--
-- IDEMPOTENCY (B-1, skeptic review PR #71 comment 5978400774): the audit
-- table doubles as the sentinel. If it holds any rows, this migration
-- already ran and the whole body is skipped — a re-push, CI retry, or
-- manual re-run can no longer re-multiply the data. (The count-based
-- sentinel proposed in the review was falsified against our data: no
-- product row ever exceeds 1,000,000p, so it would never fire.)
--
-- POST-MIGRATION VERIFICATION (run + eyeball before closing the PR):
--   SELECT count(*) FROM products WHERE price_per_unit < 1000;          -- expect 0
--   SELECT min(price_per_unit), max(price_per_unit) FROM products;      -- sane band 1000..500000
--   SELECT count(*) FROM _paise_migration_audit_20261001;               -- = rows touched
--   SELECT * FROM _paise_migration_audit_20261001 WHERE table_name = 'products'
--     AND old_value >= 1000;                                            -- straggler-guard victims (each reversible)

CREATE TABLE IF NOT EXISTS _paise_migration_audit_20261001 (
  id UUID,
  table_name TEXT,
  column_name TEXT,
  old_value NUMERIC,
  migrated_at TIMESTAMPTZ DEFAULT NOW()
);

DO $$
BEGIN
    -- B-1 sentinel: audit rows exist => already applied.
    IF EXISTS (
        SELECT 1
        FROM _paise_migration_audit_20261001
        LIMIT 1
    ) THEN
        RAISE NOTICE 'paise_unification: audit rows exist — already applied, skipping';
        RETURN;
    END IF;

    -- B-2 audit capture: record every value we are about to touch, so any
    -- misclassified row (e.g. a genuine ₹5 farmer item caught by the
    -- straggler guard) can be reversed exactly: UPDATE <t> SET <c> = old_value.
    INSERT INTO _paise_migration_audit_20261001 (id, table_name, column_name, old_value)
    SELECT id, 'products', 'price_per_unit', price_per_unit
    FROM products
    WHERE farmer_id::text = 'tenant_1_jayeone'
        OR source = 'simulation'
        OR price_per_unit < 1000;

    INSERT INTO _paise_migration_audit_20261001 (id, table_name, column_name, old_value)
    SELECT id, 'products', 'original_price', original_price
    FROM products
    WHERE original_price IS NOT NULL
        AND (
            farmer_id::text = 'tenant_1_jayeone'
            OR source = 'simulation'
            OR price_per_unit < 1000
        );

    INSERT INTO _paise_migration_audit_20261001 (id, table_name, column_name, old_value)
    SELECT id, 'coupons', 'discount_value', discount_value
    FROM coupons
    WHERE discount_type = 'fixed';

    INSERT INTO _paise_migration_audit_20261001 (id, table_name, column_name, old_value)
    SELECT id, 'coupons', 'min_order_value', min_order_value
    FROM coupons
    WHERE min_order_value IS NOT NULL
        AND min_order_value > 0;

    -- 1a. products.original_price FIRST (same predicates; price_per_unit is
    --     still rupee-magnitude here so the straggler guard sees pre-scale values).
    UPDATE products
    SET original_price = original_price * 100
    WHERE original_price IS NOT NULL
        AND (
            farmer_id::text = 'tenant_1_jayeone'
            OR source = 'simulation'
            OR price_per_unit < 1000
        );

    -- 1b. products.price_per_unit: rescale rupee-magnitude rows to paise.
    UPDATE products
    SET price_per_unit = price_per_unit * 100
    WHERE farmer_id::text = 'tenant_1_jayeone'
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
END
$$;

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
