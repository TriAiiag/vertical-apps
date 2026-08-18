-- Migration: Create wallets, wallet_transactions, and wallet_ledgers
-- Timestamp: 2026-08-11

-- 1. Wallets table
CREATE TABLE IF NOT EXISTS public.wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE UNIQUE,
    currency TEXT DEFAULT 'INR',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Wallet transactions table
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id UUID REFERENCES public.wallets(id) ON DELETE CASCADE,
    amount DECIMAL(10,2) NOT NULL,
    transaction_type TEXT NOT NULL,
    reference_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Wallet ledgers (append-only ledger)
CREATE TABLE IF NOT EXISTS public.wallet_ledgers (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  farmer_id   UUID REFERENCES public.farmers(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  amount      NUMERIC(12,2) NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('CREDIT', 'DEBIT')),
  description TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_order ON public.wallet_ledgers(order_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_farmer ON public.wallet_ledgers(farmer_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_customer ON public.wallet_ledgers(customer_id);

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledgers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wallets_service_all" ON public.wallets FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "wallet_transactions_service_all" ON public.wallet_transactions FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "wallet_ledgers_service_all" ON public.wallet_ledgers FOR ALL TO service_role USING (true) WITH CHECK (true);
