-- ============================================================================
-- WO-F14 regression suite — fixtures (applied as postgres, before tests)
-- Monetary unit: INTEGER PAISE throughout (orders.total_amount, products.
-- price_per_unit, order_items.price_locked). 1 unit = 1 paise = Rs 0.01.
-- Rs 1.00 = 100 paise. Do NOT confuse a "one-paise total" (= 1) with Rs 1.
-- ============================================================================
INSERT INTO auth.users (id, phone, raw_user_meta_data)
VALUES ('11111111-1111-1111-1111-111111111111', '+919000000001',
        '{"full_name": "Buyer One"}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO farmers (id, name, phone, is_verified)
VALUES ('22222222-2222-2222-2222-222222222222', 'Ravi', '+919000000901', true)
ON CONFLICT (id) DO NOTHING;

-- P1: Tomatoes, Rs 50.00/unit (5000 paise), stock 100
INSERT INTO products (id, farmer_id, name, price_per_unit, unit,
                      available_quantity, stock_available, is_active, category)
VALUES ('33333333-3333-3333-3333-333333333331',
        '22222222-2222-2222-2222-222222222222', 'Tomatoes', 5000, 'kg',
        100.00, true, true, 'vegetables')
ON CONFLICT (id) DO NOTHING;

-- P2: Turmeric, Rs 33.33/unit (3333 paise), stock 10 (exercises rounding)
INSERT INTO products (id, farmer_id, name, price_per_unit, unit,
                      available_quantity, stock_available, is_active, category)
VALUES ('33333333-3333-3333-3333-333333333332',
        '22222222-2222-2222-2222-222222222222', 'Turmeric', 3333, 'kg',
        10.00, true, true, 'spices')
ON CONFLICT (id) DO NOTHING;

-- P3: Green Chillies, Rs 25.00/unit (2500 paise), stock 1 (concurrency rounds)
INSERT INTO products (id, farmer_id, name, price_per_unit, unit,
                      available_quantity, stock_available, is_active, category)
VALUES ('33333333-3333-3333-3333-333333333333',
        '22222222-2222-2222-2222-222222222222', 'Green Chillies', 2500, 'kg',
        1.00, true, true, 'vegetables')
ON CONFLICT (id) DO NOTHING;

-- P4: Bunch product (non-kg units must be whole numbers).
INSERT INTO products (id, farmer_id, name, price_per_unit, unit,
                      available_quantity, stock_available, is_active, category)
VALUES ('33333333-3333-3333-3333-333333333334',
        '22222222-2222-2222-2222-222222222222', 'Spinach Bunch', 1000, 'bunch',
        10.00, true, true, 'leafy_greens')
ON CONFLICT (id) DO NOTHING;

-- P5: High-stock kg product for max-quantity and max-cart-line boundary tests.
INSERT INTO products (id, farmer_id, name, price_per_unit, unit,
                      available_quantity, stock_available, is_active, category)
VALUES ('33333333-3333-3333-3333-333333333335',
        '22222222-2222-2222-2222-222222222222', 'Boundary Test KG', 100, 'kg',
        2000.00, true, true, 'test')
ON CONFLICT (id) DO NOTHING;

-- P6..P9: one product per remaining ListingPortal unit (litre, dozen, piece,
-- 100g) for the unit-contract regressions (T11c..T11f). Non-kg units must
-- accept whole quantities and reject fractional ones.
INSERT INTO products (id, farmer_id, name, price_per_unit, unit,
                      available_quantity, stock_available, is_active, category)
VALUES ('33333333-3333-3333-3333-333333333336',
        '22222222-2222-2222-2222-222222222222', 'Deadlock Test Tomatoes', 5000, 'kg',
        100.00, true, true, 'test'),
       ('33333333-3333-3333-3333-333333333337',
        '22222222-2222-2222-2222-222222222222', 'Cow Milk', 4000, 'litre',
        50.00, true, true, 'dairy'),
       ('33333333-3333-3333-3333-333333333338',
        '22222222-2222-2222-2222-222222222222', 'Nendran Banana', 5500, 'dozen',
        50.00, true, true, 'fruits'),
       ('33333333-3333-3333-3333-333333333339',
        '22222222-2222-2222-2222-222222222222', 'Coconut', 3000, 'piece',
        50.00, true, true, 'fruits'),
       ('33333333-3333-3333-3333-33333333333a',
        '22222222-2222-2222-2222-222222222222', 'Chilli Powder 100g', 1500, '100g',
        50.00, true, true, 'spices')
ON CONFLICT (id) DO NOTHING;

-- Coupons (fixed amounts and minimums are integer paise after 20261001000000).
INSERT INTO coupons (code, discount_type, discount_value, min_order_value,
                     max_uses, current_uses, is_active)
VALUES ('WOF14PCT10',   'percentage', 10.00, 1000,    NULL, 0, true),
       ('WOF14FIXED',   'fixed',      250,   0,       NULL, 0, true),
       ('WOF14BIGMIN',  'percentage', 10.00, 100000, NULL, 0, true),
       ('WOF14LIMIT',      'fixed', 250, 0, 1, 0, true),
       ('WOF14RACE',       'fixed', 100, 0, 1, 0, true),
       ('WOF14CANCELA',    'fixed', 250, 0, 1, 0, true),
       ('WOF14CANCELB',    'fixed', 250, 0, 1, 0, true),
       ('WOF14GUEST',      'fixed', 250, 0, 1, 0, true),
       ('WOF14UNDO',       'fixed', 250, 0, 1, 0, true),
       ('WOF14DEADLK',     'fixed', 100, 0, 50, 0, true),
       ('WOF14COLLECT',    'fixed', 250, 0, 1, 0, true),
       ('WOF14PCT35',      'percentage', 35.00, 0, NULL, 0, true)
ON CONFLICT (code) DO NOTHING;

-- Make the limited-use test fixtures deterministic on every rerun.
DELETE FROM coupon_reservations cr
USING coupons c
WHERE cr.coupon_id = c.id
  AND c.code IN ('WOF14LIMIT', 'WOF14RACE', 'WOF14CANCELA', 'WOF14CANCELB', 'WOF14GUEST', 'WOF14UNDO', 'WOF14DEADLK', 'WOF14COLLECT', 'WOF14PCT35');
UPDATE coupons
SET current_uses = 0, is_active = true, expires_at = NULL
WHERE code IN ('WOF14LIMIT', 'WOF14RACE', 'WOF14CANCELA', 'WOF14CANCELB', 'WOF14GUEST', 'WOF14UNDO', 'WOF14DEADLK', 'WOF14COLLECT', 'WOF14PCT35');

-- Victim order for the gateway-order-binding tests (T4b/T4c): a legitimate
-- RAZORPAY order that already owns razorpay_order_id 'order_WOF14VICTIM01'.
-- (The partial unique index uq_orders_razorpay_order_id from migration
-- 20261009000000_webhook_hardening.sql already blocks DUPLICATE bindings on
-- the baseline — T4b is a regression guard for that existing defense.)
INSERT INTO orders (customer_name, customer_phone, customer_address,
                    total_amount, payment_method, payment_status,
                    razorpay_order_id, idempotency_key)
VALUES ('Victim', '+919000000999', 'Village 9', 50000, 'RAZORPAY', 'PENDING',
        'order_WOF14VICTIM01', 'wof14-victim')
ON CONFLICT (idempotency_key) DO NOTHING;

-- Call-outcome ledger: Phase A (authenticated/service_role/anon DO blocks)
-- records each RPC outcome here; Phase B (postgres) reads it back together
-- with the persisted rows to emit the verdict. num1/num2 carry auxiliary
-- numbers (e.g. stock-before snapshots).
CREATE TABLE IF NOT EXISTS wof14_calls (
    key       TEXT PRIMARY KEY,
    status    TEXT NOT NULL,          -- SUCCEEDED | RAISED
    detail    TEXT,
    num1      NUMERIC,
    num2      NUMERIC,
    called_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT INSERT, SELECT, UPDATE ON wof14_calls TO authenticated, service_role;

-- Per-run nonce: each suite invocation mints a fresh value. Every test that
-- PERSISTS an order builds its idempotency key as '<test>-<nonce>' (and T04c
-- mints its never-bound gateway id the same way), so the suite is RERUN-SAFE
-- against the same database: a later run can never land on the idempotency-
-- replay path of an earlier run. T06 still exercises replay deliberately
-- WITHIN a run, using its own per-run key for both calls. Ledger keys in
-- wof14_calls stay fixed -- they are upserted per test id.
CREATE TABLE IF NOT EXISTS wof14_run (
    nonce      TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
TRUNCATE wof14_run;
INSERT INTO wof14_run (nonce)
VALUES ('r' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS')
             || '-' || substr(gen_random_uuid()::text, 1, 8));
GRANT SELECT ON wof14_run TO authenticated, service_role;

-- Deterministic fixture stock for every run (idempotent reset of the three
-- fixture products above -- the INSERT ... ON CONFLICT DO NOTHING alone would
-- leave stock consumed by earlier runs, eventually starving T05 into a false
-- OUT_OF_STOCK).
UPDATE products SET available_quantity = 100.00, stock_available = true
 WHERE id = '33333333-3333-3333-3333-333333333331';
UPDATE products SET available_quantity = 10.00, stock_available = true
 WHERE id = '33333333-3333-3333-3333-333333333332';
UPDATE products SET available_quantity = 1.00, stock_available = true
 WHERE id = '33333333-3333-3333-3333-333333333333';
UPDATE products SET available_quantity = 10.00, stock_available = true
 WHERE id = '33333333-3333-3333-3333-333333333334';
UPDATE products SET available_quantity = 2000.00, stock_available = true
 WHERE id = '33333333-3333-3333-3333-333333333335';
UPDATE products SET available_quantity = 100.00, stock_available = true
 WHERE id = '33333333-3333-3333-3333-333333333336';
UPDATE products SET available_quantity = 50.00, stock_available = true
 WHERE id IN ('33333333-3333-3333-3333-333333333337',
              '33333333-3333-3333-3333-333333333338',
              '33333333-3333-3333-3333-333333333339',
              '33333333-3333-3333-3333-33333333333a');
