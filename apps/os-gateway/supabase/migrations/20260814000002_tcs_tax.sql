-- Migration: tcs_remittance_log for Phase 4-B
-- Purpose: Track TCS tax deduction on farmer payouts.

CREATE TABLE IF NOT EXISTS public.tcs_remittance_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES public.farmers(id),
    payout_id UUID NOT NULL, -- Logical reference to payout/settlement
    base_amount NUMERIC(12, 2) NOT NULL,
    tcs_rate NUMERIC(5, 4) NOT NULL, -- e.g., 0.0100 for 1%
    tcs_deducted NUMERIC(12, 2) NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'REMITTED', 'FAILED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for querying by farmer and status
CREATE INDEX IF NOT EXISTS idx_tcs_farmer_id ON public.tcs_remittance_log(farmer_id);
CREATE INDEX IF NOT EXISTS idx_tcs_status ON public.tcs_remittance_log(status);

-- RLS: Service role only (Financial tables should be strictly backend-managed)
ALTER TABLE public.tcs_remittance_log ENABLE ROW LEVEL SECURITY;
-- No public policies, meaning only service_role can access this table directly via server.
