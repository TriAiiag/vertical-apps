-- Batch 1 Fixes: Orders Table Schema and RLS
-- Run in Supabase SQL Editor

-- Add customer contact columns to orders table
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS customer_phone  text,
  ADD COLUMN IF NOT EXISTS customer_name   text,
  ADD COLUMN IF NOT EXISTS customer_address text;

-- Enable RLS
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

-- Customers can only read their own orders
CREATE POLICY IF NOT EXISTS "customers_read_own_orders"
  ON orders FOR SELECT
  USING (
    customer_id = (
      SELECT id FROM customers WHERE auth.uid()::text = id::text LIMIT 1
    )
  );

-- NOTE: REVOKE UPDATE is deferred to Batch 3 to avoid breaking current admin dashboard.
