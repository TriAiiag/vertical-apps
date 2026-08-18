-- ============================================================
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
