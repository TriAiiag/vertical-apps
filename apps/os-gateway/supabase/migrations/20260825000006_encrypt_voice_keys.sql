-- ====================================================================
-- 🔐 SECURITY FIX (P0-L8): Encrypt Voice Biometric Symmetric Keys
-- Migration: 20260825000006_encrypt_voice_keys.sql
-- Project: Jayeon OS
-- Author: Phase-6 Compliance Hardening
--
-- Background
-- ----------
-- Migration 20260805000008_voice_signatures_crypto_keys.sql introduced:
--     public.voice_signatures.symmetric_key TEXT  -- PLAINTEXT shared secret
--
-- The symmetric_key column stores the HMAC-SHA256 fallback secret used to
-- verify voice signatures. A plaintext leak would let an attacker forge
-- voice authorizations for any speaker — a catastrophic biometric bypass.
--
-- This migration:
--   1. Adds symmetric_key_encrypted (envelope: enc:<nonce>:<ct>)
--   2. Documents the server-side data-migration script (run separately)
--   3. Drops the plaintext column AFTER the migration is verified
--
-- Crypto envelope produced by
--   apps/os-gateway/src/lib/security/field-crypto.ts
-- using @noble/ciphers ChaCha20-Poly1305 (Cure53-audited, edge-safe).
--
-- Notes
-- -----
-- - The public_key column (PEM ECDSA P-256) is left as TEXT because
--   public keys are non-secret by definition.
-- - key_algorithm stays plaintext (algorithm identifier, not a secret).
-- - Decryption happens ONLY in the application layer; the DB never sees
--   the master key.
-- ====================================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1. Add the encrypted column
-- ----------------------------------------------------------------
ALTER TABLE public.voice_signatures
    ADD COLUMN IF NOT EXISTS symmetric_key_encrypted TEXT;

COMMENT ON COLUMN public.voice_signatures.symmetric_key_encrypted IS
    '🔐 P0-L8: ChaCha20-Poly1305 envelope (enc:<nonce-b64>:<ct-b64>) of the HMAC-SHA256 fallback symmetric key. Decrypt only in os-gateway via field-crypto.ts (VoiceKeyCrypto). NULL = HMAC fallback not configured (fail-closed).';

-- ----------------------------------------------------------------
-- 2. Data migration: encrypt existing plaintext symmetric_key values
-- ----------------------------------------------------------------
-- IMPORTANT: Run the one-shot server-side migration script BEFORE
-- the DROP in step 3:
--
--     pnpm tsx scripts/migrations/encrypt-existing-voice-keys.ts
--
-- That script:
--   - Reads every row where symmetric_key_encrypted IS NULL
--     and symmetric_key IS NOT NULL (legacy plaintext).
--   - Encrypts with chacha20poly1305 + random 12-byte nonce via
--     field-crypto.ts → VoiceKeyCrypto.encrypt().
--   - Verifies a roundtrip decrypt before commit.
--   - Writes the envelope to symmetric_key_encrypted.
--   - Logs row counts to migration_audit_log.
--
-- Until the script has run, the new column is NULL and the
-- application reads from the legacy plaintext column (see
-- field-crypto.ts decryptField() plaintext fallback).

-- ----------------------------------------------------------------
-- 3. Drop the plaintext column
-- ----------------------------------------------------------------
-- ⚠️  ONLY UNCOMMENT AFTER the data-migration script has run AND a
--     DBA has verified that every non-null legacy row now has a
--     matching symmetric_key_encrypted envelope. Verification query:
--
--     SELECT COUNT(*) AS unencrypted_rows
--     FROM public.voice_signatures
--     WHERE symmetric_key IS NOT NULL
--       AND symmetric_key_encrypted IS NULL;
--     -- must return 0 before proceeding.
--
--     ALTER TABLE public.voice_signatures
--         DROP COLUMN IF EXISTS symmetric_key;

-- (Intentionally left commented out for safe rollout. Enable in a
--  follow-up migration 20260826000006_drop_plaintext_voice_keys.sql
--  once verified.)

-- ----------------------------------------------------------------
-- 4. Key-rotation audit column
-- ----------------------------------------------------------------
ALTER TABLE public.voice_signatures
    ADD COLUMN IF NOT EXISTS symmetric_key_version INT NOT NULL DEFAULT 1;

COMMENT ON COLUMN public.voice_signatures.symmetric_key_version IS
    '🔐 P0-L8: Version of FIELD_ENCRYPTION_KEY used to encrypt this row. Bump on rotation; re-encrypt rows where this < current.';

COMMIT;

-- ====================================================================
-- Rollback (NOT recommended — losing plaintext is the whole point)
-- ====================================================================
-- BEGIN;
--   ALTER TABLE public.voice_signatures
--       DROP COLUMN IF EXISTS symmetric_key_encrypted,
--       DROP COLUMN IF EXISTS symmetric_key_version;
-- COMMIT;
