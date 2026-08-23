import os
from pathlib import Path

mig_dir = Path("supabase/migrations")

# 1. Fix 20260805000006_products_unit_rename.sql
f6 = mig_dir / "20260805000006_products_unit_rename.sql"
content6 = """-- 61.0 Products: Safe column rename unit_type → unit
ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'kg',
    ADD COLUMN IF NOT EXISTS unit_type TEXT DEFAULT 'kg';

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'unit_type'
    ) THEN
        UPDATE public.products
        SET unit = COALESCE(unit, unit_type, 'kg')
        WHERE unit IS NULL;
    END IF;
END $$;

UPDATE public.products
SET unit = 'kg'
WHERE unit IS NULL;

ALTER TABLE public.products
    ALTER COLUMN unit SET DEFAULT 'kg';

CREATE OR REPLACE FUNCTION public.update_products_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector := to_tsvector('english',
        coalesce(NEW.name, '') || ' ' ||
        coalesce(NEW.unit, '') || ' ' ||
        coalesce(NEW.category, '') || ' ' ||
        coalesce(NEW.acoustic_note, '')
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
"""
f6.write_text(content6, encoding="utf-8")

# 2. Fix 20260805000007_escrow_refund_queue.sql
f7 = mig_dir / "20260805000007_escrow_refund_queue.sql"
content7 = """-- 62.0 Escrow Refund Queue & Ledger Schema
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
"""
f7.write_text(content7, encoding="utf-8")

# 3. Sync to apps/os-gateway/supabase/migrations
app_mig = Path("apps/os-gateway/supabase/migrations")
for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("Fixed unit_rename and escrow_refund_queue migrations across both directories!")
