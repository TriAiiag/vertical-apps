-- ==============================================================================
-- TRIAIIAG JAYEONE OS - PHASE 4: LOGISTICS & B2C HUB SCHEMA
-- Run this in your Supabase SQL Editor to enable Wallets and the Journal.
-- ==============================================================================

-- 1. Create the Wallets Table
-- Every customer gets one wallet automatically.
CREATE TABLE IF NOT EXISTS wallets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID REFERENCES customers(id) ON DELETE CASCADE UNIQUE,
    currency TEXT DEFAULT 'INR',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 2. Create the Wallet Transactions Table (The Immutable Ledger)
-- We never update a single "balance" column directly. 
-- We insert rows here and SUM them up to prevent fraud.
CREATE TABLE IF NOT EXISTS wallet_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID REFERENCES wallets(id) ON DELETE CASCADE,
    amount DECIMAL(10,2) NOT NULL, -- Positive for Credit (Refunds), Negative for Debit (Purchases)
    transaction_type TEXT NOT NULL, -- e.g., 'REFUND_YIELD_SHORTFALL', 'PURCHASE', 'PROMO'
    reference_order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    description TEXT, -- e.g., "5kg Tomato yield deficit refund"
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 3. Create the Harvest Logs table (For the Farmer's Journal Hub)
-- This table receives data from the "Eyes" (Android App) for public viewing.
CREATE TABLE IF NOT EXISTS harvest_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    farmer_id TEXT DEFAULT 'tenant_1_jayeone',
    crop_name TEXT NOT NULL,
    image_url TEXT,
    notes TEXT, -- AI-transcribed Telugu/English notes
    gps_lat DECIMAL(9,6),
    gps_long DECIMAL(9,6),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- AUTOMATIC WALLET CREATION TRIGGER
-- Ensures every new customer gets a wallet instantly.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_customer_wallet()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.wallets (customer_id)
    VALUES (NEW.id);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Check if trigger exists before creating
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'on_customer_created') THEN
        CREATE TRIGGER on_customer_created
        AFTER INSERT ON public.customers
        FOR EACH ROW EXECUTE FUNCTION public.handle_new_customer_wallet();
    END IF;
END $$;
