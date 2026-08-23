-- 20260814000002_tcs_tax.sql
CREATE TABLE IF NOT EXISTS public.tcs_remittance_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id),
    payout_id TEXT,
    gross_amount BIGINT NOT NULL,
    tcs_rate NUMERIC(5,4) NOT NULL DEFAULT 0.0100,
    tcs_amount BIGINT NOT NULL,
    net_payout BIGINT NOT NULL,
    financial_quarter TEXT NOT NULL,
    form_27eq_filed BOOLEAN DEFAULT false,
    remitted_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.tcs_remittance_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins access tcs log" ON public.tcs_remittance_log;
CREATE POLICY "Admins access tcs log" ON public.tcs_remittance_log FOR ALL USING (false);
