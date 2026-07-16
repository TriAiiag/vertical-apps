-- 43.0_missing_indexes.sql
-- Jayeone OS: Missing Index Remediation

-- 1. Farmers JSONB crops array — enables fast "find all tomato farmers" queries
CREATE INDEX IF NOT EXISTS idx_farmers_crops 
  ON farmers USING GIN(crops);

-- 2. Farmers lat/lng spatial search — enables fast Shield Broadcast radius queries
CREATE INDEX IF NOT EXISTS idx_farmers_location 
  ON farmers(lat, lng);

-- 3. Orders customer_phone — the most frequent customer query  
CREATE INDEX IF NOT EXISTS idx_orders_customer_phone 
  ON orders(customer_phone);

-- 4. Orders farmer_id — admin payout dashboard queries
CREATE INDEX IF NOT EXISTS idx_orders_farmer_id 
  ON orders(farmer_id);

-- 5. Intelligence vault: composite for ML pipeline
CREATE INDEX IF NOT EXISTS idx_vault_pipeline 
  ON intelligence_vault(gold_label, tier, created_at DESC);

-- 6. Arbiter decisions: composite for confidence analysis
CREATE INDEX IF NOT EXISTS idx_arbiter_farmer_created 
  ON arbiter_decisions(farmer_id, created_at DESC);

-- 7. Wallet ledgers: order lookup for escrow queries
CREATE INDEX IF NOT EXISTS idx_wallet_order_id 
  ON wallet_ledgers(order_id);

-- 8. Products: arbiter_status filter
CREATE INDEX IF NOT EXISTS idx_products_status_farmer 
  ON products(arbiter_status, farmer_id) 
  WHERE arbiter_status = 'SAFE';
