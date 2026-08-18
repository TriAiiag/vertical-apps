-- Migration: Create wallet_ledgers table for financial auditability
-- Timestamp: 2026-08-11

CREATE TABLE IF NOT EXISTS wallet_ledgers (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID REFERENCES orders(id) ON DELETE SET NULL,
  farmer_id   UUID REFERENCES farmers(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  amount      NUMERIC(12,2) NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('CREDIT', 'DEBIT')),
  description TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_order ON wallet_ledgers(order_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_farmer ON wallet_ledgers(farmer_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_customer ON wallet_ledgers(customer_id);

ALTER TABLE wallet_ledgers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wallet_ledgers_service_all" ON wallet_ledgers
  FOR ALL TO service_role USING (true) WITH CHECK (true);
