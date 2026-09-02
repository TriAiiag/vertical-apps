// ====================================================================
// 🔐 SECURITY FIX (P0-L7 / P0-L8): Field-level Encryption Utility
// CORRECTED by Phase-6 audit — drop-in replacement for the bundle's
// field-crypto.ts (their version's imports do not resolve).
//
// File: apps/os-gateway/src/lib/security/field-crypto.ts
//
// ⚠️ CORRECTIONS vs the submitted bundle (2026-09-02 audit):
//   1. `@noble/ciphers/chacha`  → `@noble/ciphers/chacha.js`
//      (@noble/ciphers@2.x exports map only defines './chacha.js';
//       the unsuffixed specifier fails with ERR_PACKAGE_PATH_NOT_EXPORTED
//       on every current npm install — empirically verified against
//       @noble/ciphers@2.4.0.)
//   2. `@noble/hashes/utils`    → `@noble/hashes/utils.js`
//      (same exports-map rule; @noble/hashes@2.4.0 only exports './utils.js')
//   3. @noble/hashes is a REAL, DIRECT dependency — it is NOT a transitive
//      dep of @noble/ciphers@2.4.0 (that package has zero dependencies),
//      so it MUST be added to package.json explicitly. The bundle's README
//      claimed "only 3 new npm dependencies" — wrong, this is the 4th.
//   4. Call-pattern chacha20poly1305(key, nonce).encrypt(data) is VALID on
//      v2.4.0 — verified by roundtrip test. No change needed.
//
// Install (corrected):
//   cd apps/os-gateway && npm install @noble/ciphers @noble/hashes
//
// Purpose: Encrypt PII / biometric keys at rest using ChaCha20-Poly1305.
// Library: @noble/ciphers — Cure53-audited (via @noble/hashes lineage),
//          pure JS. NOTE: this file uses Node Buffer for base64 — it is
//          NODE-RUNTIME only, not edge-runtime (contrary to the bundle's
//          "edge-runtime-safe" claim). All call sites are os-gateway
//          Node routes, so this is fine.
// ====================================================================

import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { randomBytes } from '@noble/hashes/utils.js';

/**
 * 32-byte master key, hex-encoded (64 hex chars).
 * Provisioned via secret manager (Supabase Vault / Doppler / AWS SM).
 * Rotating the key requires a re-encrypt migration (see reEncryptField).
 */
const KEY = process.env.FIELD_ENCRYPTION_KEY;

const PREFIX = 'enc';
const KEY_LENGTH_BYTES = 32;
const NONCE_LENGTH_BYTES = 12;

function getKey(): Uint8Array {
    if (!KEY) {
        // 🔐 SECURITY FIX (P0-L7): Fail-closed — never silently encrypt with a
        // default or empty key. Callers must provision FIELD_ENCRYPTION_KEY.
        throw new Error(
            'FIELD_ENCRYPTION_KEY is not set. Refusing to perform field encryption (fail-closed).'
        );
    }
    const key = Buffer.from(KEY, 'hex');
    if (key.length !== KEY_LENGTH_BYTES) {
        throw new Error(
            `FIELD_ENCRYPTION_KEY must be ${KEY_LENGTH_BYTES} bytes (64 hex chars). Got ${key.length} bytes.`
        );
    }
    return key;
}

/**
 * Encrypt a plaintext string and return a self-describing envelope:
 *   "enc:<base64-nonce>:<base64-ciphertext>"
 * A fresh 96-bit nonce is generated per call (never reused).
 */
export function encryptField(plaintext: string): string {
    if (plaintext == null) return null as unknown as string;
    const key = getKey();
    const nonce = randomBytes(NONCE_LENGTH_BYTES);
    const cipher = chacha20poly1305(key, nonce);
    const ciphertext = cipher.encrypt(Buffer.from(plaintext, 'utf8'));
    return `${PREFIX}:${Buffer.from(nonce).toString('base64')}:${Buffer.from(ciphertext).toString('base64')}`;
}

/**
 * Decrypt an envelope produced by encryptField().
 * If the input is NOT an `enc:` envelope (e.g. legacy plaintext from before
 * the migration), it is returned as-is — this is the plaintext fallback that
 * enables zero-downtime rollout.
 *
 * ⚠️ SECURITY NOTE (audit): the plaintext fallback means any attacker with a
 * WRITE path to the column can store plaintext and have it read back. This
 * is an accepted migration-period trade-off ONLY. Once the *_encrypted
 * columns are the sole writers' target and the plaintext columns are
 * dropped (see 20260826000005_drop_plaintext_bank_fields.sql), tighten this
 * to throw on non-envelope input.
 */
export function decryptField(encrypted: string): string {
    if (!encrypted || typeof encrypted !== 'string') return encrypted;
    const parts = encrypted.split(':');
    if (parts.length !== 3 || parts[0] !== PREFIX) {
        // Plaintext fallback (legacy rows not yet migrated).
        return encrypted;
    }
    const [, nonceB64, dataB64] = parts;
    const key = getKey();
    const nonce = Buffer.from(nonceB64, 'base64');
    const cipher = chacha20poly1305(key, nonce);
    const plaintext = cipher.decrypt(Buffer.from(dataB64, 'base64'));
    return Buffer.from(plaintext).toString('utf8');
}

/**
 * Return a masked representation for logs / UI:
 *   "****" + last 4 chars of the decrypted value.
 * On any error (corrupt envelope, missing key), returns "****" so logs
 * never leak the raw value via an exception path.
 */
export function maskField(encrypted: string): string {
    try {
        const decrypted = decryptField(encrypted);
        if (!decrypted) return '****';
        return '****' + decrypted.slice(-4);
    } catch {
        return '****';
    }
}

/**
 * Determine whether a stored value is an encrypted envelope.
 * Useful for migration scripts and assertions.
 */
export function isEncrypted(value: string | null | undefined): boolean {
    if (!value) return false;
    const parts = value.split(':');
    return parts.length === 3 && parts[0] === PREFIX;
}

/**
 * Key-rotation helper (for future key rotations):
 * decrypts with the *old* key, then re-encrypts with the *new* key.
 */
export function reEncryptField(
    encrypted: string,
    oldKeyHex: string,
    newKeyHex: string
): string {
    // Decrypt with old key
    const oldKey = Buffer.from(oldKeyHex, 'hex');
    const parts = encrypted.split(':');
    if (parts.length !== 3 || parts[0] !== PREFIX) {
        // Legacy plaintext — encrypt directly with the new key.
        const newKey = Buffer.from(newKeyHex, 'hex');
        const nonce = randomBytes(NONCE_LENGTH_BYTES);
        const cipher = chacha20poly1305(newKey, nonce);
        const ciphertext = cipher.encrypt(Buffer.from(encrypted, 'utf8'));
        return `${PREFIX}:${Buffer.from(nonce).toString('base64')}:${Buffer.from(ciphertext).toString('base64')}`;
    }
    const [, oldNonceB64, oldDataB64] = parts;
    const oldNonce = Buffer.from(oldNonceB64, 'base64');
    const oldCipher = chacha20poly1305(oldKey, oldNonce);
    const plaintext = Buffer.from(oldCipher.decrypt(Buffer.from(oldDataB64, 'base64'))).toString('utf8');

    // Encrypt with new key
    const newKey = Buffer.from(newKeyHex, 'hex');
    const newNonce = randomBytes(NONCE_LENGTH_BYTES);
    const newCipher = chacha20poly1305(newKey, newNonce);
    const newCiphertext = newCipher.encrypt(Buffer.from(plaintext, 'utf8'));
    return `${PREFIX}:${Buffer.from(newNonce).toString('base64')}:${Buffer.from(newCiphertext).toString('base64')}`;
}

// ====================================================================
// Convenience accessors for the Jayeon domain.
// Repository code should use these instead of raw encrypt/decrypt so the
// column mapping stays in one place.
// ====================================================================

export const BankAccountCrypto = {
    encrypt: (plaintext: string) => encryptField(plaintext),
    decrypt: (envelope: string) => decryptField(envelope),
    mask: (envelope: string) => maskField(envelope),
};

export const IfscCrypto = {
    encrypt: (plaintext: string) => encryptField(plaintext),
    decrypt: (envelope: string) => decryptField(envelope),
    mask: (envelope: string) => maskField(envelope),
};

export const VoiceKeyCrypto = {
    encrypt: (plaintext: string) => encryptField(plaintext),
    decrypt: (envelope: string) => decryptField(envelope),
};
