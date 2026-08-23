import os
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

# 1. Fix 20260805000008_voice_signatures_crypto_keys.sql
f8 = mig_dir / "20260805000008_voice_signatures_crypto_keys.sql"
content8 = """-- ============================================================
-- MIGRATION: 20260805000008_voice_signatures_crypto_keys.sql
-- Project: Jayeon OS
-- Patch: 8 (Voice Verify — Real ECDSA)
-- Description: Adds cryptographic key columns to voice_signatures table
-- ============================================================

CREATE TABLE IF NOT EXISTS public.voice_signatures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    authorized_speaker_name TEXT UNIQUE NOT NULL,
    watermark_frequency_hz NUMERIC NOT NULL,
    voice_clone_model TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.voice_signatures
    ADD COLUMN IF NOT EXISTS public_key TEXT,
    ADD COLUMN IF NOT EXISTS symmetric_key TEXT,
    ADD COLUMN IF NOT EXISTS key_algorithm TEXT DEFAULT 'ECDSA-P256-SHA256',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

COMMENT ON COLUMN public.voice_signatures.public_key IS 'PEM-encoded ECDSA P-256 public key for asymmetric signature verification. NULL = not configured (fail-closed).';
COMMENT ON COLUMN public.voice_signatures.symmetric_key IS 'Shared secret for HMAC-SHA256 fallback. NULL = not configured.';
COMMENT ON COLUMN public.voice_signatures.key_algorithm IS 'Algorithm: ECDSA-P256-SHA256 (default) or HMAC-SHA256.';
"""
f8.write_text(content8, encoding="utf-8")

# 2. Fix 20260812100005_media_moderation.sql
fm = mig_dir / "20260812100005_media_moderation.sql"
contentm = """-- 20260812100005_media_moderation.sql
-- Adds moderation fields to harvest_logs for S4-C

CREATE TABLE IF NOT EXISTS public.harvest_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id) ON DELETE CASCADE,
    crop_name TEXT,
    quantity NUMERIC,
    harvest_date DATE DEFAULT CURRENT_DATE,
    media_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.harvest_logs
    ADD COLUMN IF NOT EXISTS moderation_status TEXT DEFAULT 'PENDING' CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    ADD COLUMN IF NOT EXISTS moderation_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_harvest_logs_moderation_status
    ON public.harvest_logs (moderation_status)
    WHERE moderation_status = 'PENDING';
"""
fm.write_text(contentm, encoding="utf-8")

# 3. Fix 20260814000004_add_indexes.sql
fi = mig_dir / "20260814000004_add_indexes.sql"
contenti = """-- 20260814000004_add_indexes.sql
CREATE INDEX IF NOT EXISTS idx_orders_customer_created_at ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_created_at ON public.reviews(customer_id, created_at DESC);
"""
fi.write_text(contenti, encoding="utf-8")

# 4. Sync all to apps/os-gateway/supabase/migrations
for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("All migration fixes successfully applied and synchronized!")
