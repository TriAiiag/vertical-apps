-- ==============================================================================
-- 🌾 JAYEON OS — PAYOUTS, TCS TAX COMPLIANCE & PROXY AUDIT MIGRATION (59.0)
-- ==============================================================================

-- 1. Extend farmers table with statutory PAN and turnover columns
ALTER TABLE public.farmers 
  ADD COLUMN IF NOT EXISTS pan_number TEXT,
  ADD COLUMN IF NOT EXISTS cumulative_turnover BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pan_verified_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_farmers_pan ON public.farmers(pan_number);

-- 2. Payouts ledger table
CREATE TABLE IF NOT EXISTS public.payouts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id           UUID NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  amount              BIGINT NOT NULL,              -- Amount in paise
  status              TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSED', 'FAILED', 'HELD_FOR_COMPLIANCE')),
  tcs_amount          BIGINT DEFAULT 0,             -- TCS withheld in paise
  net_amount          BIGINT,                       -- Net payout in paise
  razorpay_payout_id  TEXT,
  error_message       TEXT,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  processed_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payouts_farmer_status ON public.payouts(farmer_id, status);
CREATE INDEX IF NOT EXISTS idx_payouts_status ON public.payouts(status);

-- 3. TCS Remittance Log (Statutory Section 206C(1H) Audit Trail)
CREATE TABLE IF NOT EXISTS public.tcs_remittance_log (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id           UUID NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  payout_id           UUID,
  tcs_amount          BIGINT NOT NULL,              -- In paise
  gross_amount        BIGINT NOT NULL,              -- In paise
  cumulative_turnover BIGINT NOT NULL DEFAULT 0,    -- In paise
  financial_year      TEXT NOT NULL DEFAULT 'FY2025-26', -- e.g. 'FY2025-26'
  rate_applied        NUMERIC(5,4) NOT NULL DEFAULT 0.0010, -- e.g. 0.0010 or 0.0500
  pan_provided        BOOLEAN NOT NULL DEFAULT false,
  remitted_at         TIMESTAMPTZ DEFAULT NOW(),
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.tcs_remittance_log
  ADD COLUMN IF NOT EXISTS cumulative_turnover BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS financial_year TEXT,
  ADD COLUMN IF NOT EXISTS rate_applied NUMERIC(5,4),
  ADD COLUMN IF NOT EXISTS pan_provided BOOLEAN DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_tcs_log_farmer_fy ON public.tcs_remittance_log(farmer_id, financial_year);

-- 4. Proxy Audit Log (Admin LLM usage telemetry)
CREATE TABLE IF NOT EXISTS public.proxy_audit_log (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id       UUID,
  model               TEXT NOT NULL,
  input_tokens        INTEGER,
  output_tokens       INTEGER,
  request_size_bytes  INTEGER,
  ip_prefix           TEXT,
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_proxy_audit_created ON public.proxy_audit_log(created_at DESC);

-- 5. Enable Row Level Security (RLS)
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tcs_remittance_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proxy_audit_log ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies
DROP POLICY IF EXISTS "Farmers view own payouts" ON public.payouts;
CREATE POLICY "Farmers view own payouts" ON public.payouts
  FOR SELECT TO authenticated
  USING (
    farmer_id IN (
      SELECT id FROM public.farmers WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Service role manages payouts" ON public.payouts;
CREATE POLICY "Service role manages payouts" ON public.payouts
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role manages tcs_log" ON public.tcs_remittance_log;
CREATE POLICY "Service role manages tcs_log" ON public.tcs_remittance_log
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role manages proxy_audit_log" ON public.proxy_audit_log;
CREATE POLICY "Service role manages proxy_audit_log" ON public.proxy_audit_log
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- 7. Grant access to service_role and authenticated
GRANT SELECT ON public.payouts TO authenticated;
GRANT ALL ON public.payouts TO service_role;
GRANT ALL ON public.tcs_remittance_log TO service_role;
GRANT ALL ON public.proxy_audit_log TO service_role;
