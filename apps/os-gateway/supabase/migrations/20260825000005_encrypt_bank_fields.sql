-- ====================================================================
-- 🔐 SECURITY FIX (P0-L7): Encrypt Bank Account Numbers & IFSC at Rest
-- Migration: 20260825000005_encrypt_bank_fields.sql
-- Project: Jayeon OS
-- Author: Phase-6 Compliance Hardening
--
-- Background
-- ----------
-- Migration 20260818100002_consolidated_financial_ledgers.sql introduced:
--     public.farmers.bank_account_number TEXT   -- PLAINTEXT (PII)
--     public.farmers.bank_ifsc_code      TEXT   -- PLAINTEXT (PII)
--
-- Storing bank account numbers and IFSC codes in plaintext violates
-- RBI DPDP §8(5), PCI-DSS-like best practice for financial identifiers,
-- and the Jayeon OS security baseline (P0-L7). A read-only DB snapshot
-- leak would expose every farmer's bank account.
--
-- This migration:
--   1. Adds *_encrypted columns (envelope format: enc:<nonce>:<ct>)
--   2. Documents the server-side data-migration script (run separately)
--   3. Drops the plaintext columns AFTER the migration is verified
--
-- The crypto envelope is produced by
--   apps/os-gateway/src/lib/security/field-crypto.ts
-- using @noble/ciphers ChaCha20-Poly1305 with a 96-bit per-row nonce.
--
-- RLS Note
-- --------
-- The farmers table already enforces RLS; the new encrypted columns
-- inherit that policy. Decryption happens ONLY in the application layer
-- (os-gateway) which uses the service-role key — never in the DB.
-- ====================================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1. Add encrypted columns alongside the plaintext ones
-- ----------------------------------------------------------------
ALTER TABLE public.farmers
    ADD COLUMN IF NOT EXISTS bank_account_number_encrypted TEXT,
    ADD COLUMN IF NOT EXISTS bank_ifsc_encrypted TEXT;

COMMENT ON COLUMN public.farmers.bank_account_number_encrypted IS
    '🔐 P0-L7: ChaCha20-Poly1305 envelope (enc:<nonce-b64>:<ct-b64>) of the farmer bank account number. Decrypt only in os-gateway via field-crypto.ts. Never expose via API; use maskField() for display.';
COMMENT ON COLUMN public.farmers.bank_ifsc_encrypted IS
    '🔐 P0-L7: ChaCha20-Poly1305 envelope of the IFSC code. Same handling as bank_account_number_encrypted.';

-- ----------------------------------------------------------------
-- 2. Data migration: encrypt existing plaintext values
-- ----------------------------------------------------------------
-- IMPORTANT: This CANNOT be done in pure SQL because the master key
-- (FIELD_ENCRYPTION_KEY) MUST NOT live in the database. Run the
-- one-shot server-side migration script BEFORE the DROP in step 3:
--
--     pnpm tsx scripts/migrations/encrypt-existing-bank-fields.ts
--
-- That script:
--   - Reads every row where bank_account_number_encrypted IS NULL
--     and bank_account_number IS NOT NULL (legacy plaintext).
--   - Encrypts with chacha20poly1305 + random 12-byte nonce.
--   - Writes the envelope to bank_account_number_encrypted.
--   - Repeats for bank_ifsc_code -> bank_ifsc_encrypted.
--   - Verifies a roundtrip decrypt before commit.
--   - Logs row counts to migration_audit_log.
--
-- Until the script has run, the new columns are NULL and the
-- application reads from the legacy plaintext columns (see
-- field-crypto.ts decryptField() plaintext fallback).

-- ----------------------------------------------------------------
-- 3. Drop the plaintext columns
-- ----------------------------------------------------------------
-- ⚠️  ONLY UNCOMMENT AFTER the data-migration script has run AND a
--     DBA has verified that every non-null legacy row now has a
--     matching *_encrypted envelope. Verification query:
--
--     SELECT COUNT(*) AS unencrypted_rows
--     FROM public.farmers
--     WHERE (bank_account_number IS NOT NULL AND bank_account_number_encrypted IS NULL)
--        OR (bank_ifsc_code      IS NOT NULL AND bank_ifsc_encrypted      IS NULL);
--     -- must return 0 before proceeding.
--
--     ALTER TABLE public.farmers
--         DROP COLUMN IF EXISTS bank_account_number,
--         DROP COLUMN IF EXISTS bank_ifsc_code;

-- (The DROP is intentionally left commented out to keep this migration
--  safe to apply in production. Enable it in a follow-up migration
--  20260826000005_drop_plaintext_bank_fields.sql once verified.)

-- ----------------------------------------------------------------
-- 4. Audit column (optional but recommended): track last rotation
-- ----------------------------------------------------------------
ALTER TABLE public.farmers
    ADD COLUMN IF NOT EXISTS bank_fields_key_version INT NOT NULL DEFAULT 1;

COMMENT ON COLUMN public.farmers.bank_fields_key_version IS
    '🔐 P0-L7: Version of FIELD_ENCRYPTION_KEY used to encrypt this row. Bump on key rotation; re-encrypt rows where this < current.';

COMMIT;

-- ====================================================================
-- Rollback (NOT recommended — losing plaintext is the whole point)
-- ====================================================================
-- BEGIN;
--   ALTER TABLE public.farmers
--       DROP COLUMN IF EXISTS bank_account_number_encrypted,
--       DROP COLUMN IF EXISTS bank_ifsc_encrypted,
--       DROP COLUMN IF EXISTS bank_fields_key_version;
-- COMMIT;
