-- Migration: Add Arbiter Telemetry Columns to Products
-- Description: Adds columns for purity score, affected area, and arbiter status to the products table.
-- Also ensures indices for performance when matching by farmer_id and name.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE products 
  ADD COLUMN IF NOT EXISTS purity_score       DECIMAL(5,4),
  ADD COLUMN IF NOT EXISTS last_scan_at       TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS arbiter_status     TEXT,
  ADD COLUMN IF NOT EXISTS affected_area_pct  DECIMAL(5,2);

-- Ensure farmer_id index for fast lookups during telemetry writes
CREATE INDEX IF NOT EXISTS idx_products_farmer_id ON products(farmer_id);
CREATE INDEX IF NOT EXISTS idx_products_name_trgm ON products USING gin (name gin_trgm_ops);
