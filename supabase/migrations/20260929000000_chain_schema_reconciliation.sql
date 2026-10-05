-- CHAIN-VS-LIVE SCHEMA RECONCILIATION (PR #71 fix commit; CI-caught).
-- Context: CI builds databases from the migration chain alone. The chain's
-- products table (20260730000000_init_schema.sql) never gained columns that
-- application code writes:
--   * simulate-tick cron writes original_price, source, arbiter_status
--   * the drift was invisible until the paise migration failed CI with
--     SQLSTATE 42703 on original_price (run 37191307935).
-- This migration converges the chain to the live shape using IF NOT EXISTS
-- guards, so it is a no-op on databases that already have the columns and a
-- repair on chain-built ones. Idempotent by construction.
ALTER TABLE products
ADD COLUMN IF NOT EXISTS original_price INTEGER,
ADD COLUMN IF NOT EXISTS source TEXT,
ADD COLUMN IF NOT EXISTS arbiter_status TEXT;
