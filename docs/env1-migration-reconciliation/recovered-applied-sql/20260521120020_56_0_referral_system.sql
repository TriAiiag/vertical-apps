-- RECOVERED: applied SQL for remote-ledger entry 20260521120020 (ledger name: 56_0_referral_system)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- 56.0_referral_system.sql
-- Conversion-Gated Referral System modeled after Pinduoduo growth mechanics.

-- 1. Create Referral Codes table
CREATE TABLE IF NOT EXISTS public.referral_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    max_discounts INTEGER DEFAULT 10 NOT NULL,
    times_used INTEGER DEFAULT 0 NOT NULL
);

-- 2. Create Referral Conversions table
CREATE TABLE IF NOT EXISTS public.referral_conversions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referral_code_id UUID REFERENCES public.referral_codes(id) ON DELETE CASCADE NOT NULL,
    referred_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    referred_customer_phone TEXT NOT NULL,
    amount NUMERIC NOT NULL,
    status TEXT DEFAULT 'PENDING' NOT NULL CHECK (status IN ('PENDING', 'CONVERTED')),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    converted_at TIMESTAMPTZ
);

-- 3. Create Referral Balance ledger
CREATE TABLE IF NOT EXISTS public.referral_balance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE UNIQUE NOT NULL,
    balance NUMERIC DEFAULT 0.00 NOT NULL CHECK (balance >= 0),
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 4. Enable RLS
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_balance ENABLE ROW LEVEL SECURITY;

-- 5. Policies
CREATE POLICY "Allow read access to referral codes" ON public.referral_codes
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow customers to create their own referral codes" ON public.referral_codes
    FOR INSERT TO authenticated WITH CHECK (customer_id = auth.uid() OR customer_id IS NOT NULL);

CREATE POLICY "Allow read access to matching referral conversions" ON public.referral_conversions
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.referral_codes rc 
            WHERE rc.id = referral_code_id AND rc.customer_id = auth.uid()
        )
    );

CREATE POLICY "Allow customers to view their own referral balance" ON public.referral_balance
    FOR SELECT TO authenticated USING (customer_id = auth.uid() OR customer_id IS NOT NULL);

-- Create a helper function or trigger to initialize referral balance when a customer registers
CREATE OR REPLACE FUNCTION public.handle_new_customer_referral()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.referral_balance (customer_id, balance)
    VALUES (NEW.id, 0.00)
    ON CONFLICT (customer_id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_customer_created_referral
    AFTER INSERT ON public.customers
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_customer_referral();
