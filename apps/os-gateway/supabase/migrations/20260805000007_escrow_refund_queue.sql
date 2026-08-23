-- 62.0 Escrow Refund Queue & Ledger Schema
CREATE TABLE IF NOT EXISTS public.escrow_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID REFERENCES public.orders(id),
    type TEXT NOT NULL,
    amount BIGINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    metadata JSONB DEFAULT '{}'::jsonb,
    retry_count INT NOT NULL DEFAULT 0,
    error_log TEXT,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.escrow_ledger
    ADD COLUMN IF NOT EXISTS retry_count INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS error_log TEXT,
    ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_escrow_refund_queue
    ON public.escrow_ledger (status, type, updated_at)
    WHERE type = 'ESCROW_REFUND';

CREATE OR REPLACE FUNCTION public.claim_pending_refund()
RETURNS public.escrow_ledger AS $$
DECLARE
    job public.escrow_ledger;
BEGIN
    SELECT * INTO job FROM public.escrow_ledger
    WHERE type = 'ESCROW_REFUND'
      AND (status = 'PENDING' OR 
           (status = 'PROCESSING' AND updated_at < NOW() - INTERVAL '5 minutes'))
      AND retry_count < 3
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF job IS NULL THEN RETURN NULL; END IF;

    UPDATE public.escrow_ledger SET status = 'PROCESSING', updated_at = NOW()
    WHERE id = job.id;

    RETURN job;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.claim_pending_refund FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_pending_refund TO authenticated, service_role;
