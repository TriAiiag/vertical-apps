-- ====================================================================
-- Jayeon OS: Consolidated Financial Ledgers Migration
-- File: 20260818100002_consolidated_financial_ledgers.sql
-- Domain: Wallets, Payouts, Expenses, COD Tracking, Escrow Refunds, Coupons
-- ====================================================================

-- 1. Farmer Payout KYC & Accounting (from 47.0)
ALTER TABLE public.farmers
    ADD COLUMN IF NOT EXISTS payout_upi_id TEXT NULL,
    ADD COLUMN IF NOT EXISTS bank_account_number TEXT NULL,
    ADD COLUMN IF NOT EXISTS bank_ifsc_code TEXT NULL,
    ADD COLUMN IF NOT EXISTS payout_kyc_status TEXT DEFAULT 'UNVERIFIED';

-- 2. Farm Operating Expenses (from 47.0)
CREATE TABLE IF NOT EXISTS public.farm_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id) ON DELETE CASCADE,
    expense_type TEXT NOT NULL CHECK (expense_type IN ('LABOR', 'VEHICLE_TRANSPORT', 'INPUT_BUY', 'OTHER')),
    amount BIGINT NOT NULL CHECK (amount > 0),
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farm_expenses_farmer ON public.farm_expenses(farmer_id);

-- 3. Platform Daily P&L Expenses (from 53.0)
CREATE TABLE IF NOT EXISTS public.platform_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category TEXT NOT NULL CHECK (category IN ('PROCUREMENT', 'FUEL', 'PACKAGING', 'OTHER')),
    amount BIGINT NOT NULL CHECK (amount > 0 AND amount < 10000000),
    description TEXT,
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_platform_expenses_date ON public.platform_expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_platform_expenses_category ON public.platform_expenses(category);

-- 4. Discount Codes & Usage Tracking (from 58.0)
CREATE TABLE IF NOT EXISTS public.discount_codes (
    code TEXT PRIMARY KEY,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
    discount_value NUMERIC(10,2) NOT NULL CHECK (discount_value >= 0),
    min_order_value NUMERIC(10,2) DEFAULT 0 CHECK (min_order_value >= 0),
    max_uses INTEGER,
    current_uses INTEGER DEFAULT 0,
    expires_at TIMESTAMPTZ,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.discount_code_uses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT REFERENCES public.discount_codes(code),
    order_id UUID NOT NULL,
    customer_phone TEXT NOT NULL,
    used_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discount_code_uses_order ON public.discount_code_uses(order_id);
CREATE INDEX IF NOT EXISTS idx_discount_code_uses_phone ON public.discount_code_uses(customer_phone);

-- 5. Escrow Refund Queue Support (from 62.0)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'escrow_ledger') THEN
        ALTER TABLE public.escrow_ledger
            ADD COLUMN IF NOT EXISTS retry_count INT NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS error_log TEXT,
            ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

        CREATE INDEX IF NOT EXISTS idx_escrow_refund_queue
            ON public.escrow_ledger (status, type, updated_at)
            WHERE type = 'ESCROW_REFUND';
    END IF;
END $$;
