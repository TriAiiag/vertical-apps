-- Wallet and Immutable Double-Entry Ledger System

CREATE TABLE IF NOT EXISTS public.wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID UNIQUE REFERENCES public.farmers(id) ON DELETE CASCADE,
    balance BIGINT NOT NULL DEFAULT 0,
    frozen_balance BIGINT NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id UUID REFERENCES public.wallets(id) ON DELETE CASCADE,
    amount BIGINT NOT NULL,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('CREDIT', 'DEBIT', 'HOLD', 'RELEASE')),
    reference_id TEXT,
    reference_type TEXT,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wallet_ledgers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID REFERENCES public.wallet_transactions(id) ON DELETE CASCADE,
    account_type TEXT NOT NULL,
    debit BIGINT NOT NULL DEFAULT 0,
    credit BIGINT NOT NULL DEFAULT 0,
    entry_timestamp TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledgers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmers read own wallet" ON public.wallets;
CREATE POLICY "Farmers read own wallet" ON public.wallets FOR SELECT USING (auth.uid() = farmer_id);

DROP POLICY IF EXISTS "Farmers read own transactions" ON public.wallet_transactions;
CREATE POLICY "Farmers read own transactions" ON public.wallet_transactions FOR SELECT
USING (wallet_id IN (SELECT id FROM public.wallets WHERE farmer_id = auth.uid()));

DROP POLICY IF EXISTS "Ledger admin only" ON public.wallet_ledgers;
CREATE POLICY "Ledger admin only" ON public.wallet_ledgers FOR SELECT USING (false);
