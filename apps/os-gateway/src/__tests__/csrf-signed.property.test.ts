/**
 * L1 Property Test — Signed CSRF Token (Phase 1 #8 graduation)
 *
 * Tests the signed double-submit CSRF token implementation.
 *
 * INVARIANTS:
 *   1. sign(nonce, secret) verifies under verify(token, secret) — round-trip
 *   2. sign(nonce, secret1) does NOT verify under verify(token, secret2) — key asymmetry
 *   3. Forged tokens (random nonce + random signature) never verify
 *   4. Malformed tokens (no dot, empty nonce, empty signature) never verify
 *   5. Same nonce + same secret always produces the same signature (deterministic)
 *
 * Tier: L1 (property-based, deterministic, blocking).
 */

import { describe, expect, test } from '@jest/globals';
import fc from 'fast-check';
import { _signTokenForTesting, _verifyTokenForTesting } from '@/lib/security/csrf';

describe('L1 Property: Signed CSRF Token (Phase 1 #8 graduation)', () => {

    test('Property 1: sign(nonce, secret) verifies under verify(token, secret) — round-trip', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 1, maxLength: 64 }).filter(s => !s.includes('.')),
                fc.string({ minLength: 16, maxLength: 64 }),
                async (nonce, secret) => {
                    const token = _signTokenForTesting(nonce, secret);
                    const isValid = _verifyTokenForTesting(token, secret);
                    expect(isValid).toBe(true);
                }
            ),
            { numRuns: 100, endOnFailure: true }
        );
    });

    test('Property 2: sign(nonce, secret1) does NOT verify under verify(token, secret2) — key asymmetry', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 1, maxLength: 64 }).filter(s => !s.includes('.')),
                fc.string({ minLength: 16, maxLength: 64 }),
                fc.string({ minLength: 16, maxLength: 64 }),
                async (nonce, secret1, secret2) => {
                    fc.pre(secret1 !== secret2);

                    const token = _signTokenForTesting(nonce, secret1);
                    const isValid = _verifyTokenForTesting(token, secret2);
                    expect(isValid).toBe(false);
                }
            ),
            { numRuns: 50, endOnFailure: true }
        );
    });

    test('Property 3: Forged tokens (random nonce + random signature) never verify', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 1, maxLength: 64 }).filter(s => !s.includes('.')),
                fc.hexaString({ minLength: 64, maxLength: 64 }),
                fc.string({ minLength: 16, maxLength: 64 }),
                async (fakeNonce, fakeSignature, secret) => {
                    const forgedToken = `${fakeNonce}.${fakeSignature}`;
                    const isValid = _verifyTokenForTesting(forgedToken, secret);
                    // Should fail (astronomically unlikely to match by chance)
                    expect(isValid).toBe(false);
                }
            ),
            { numRuns: 50, endOnFailure: true }
        );
    });

    test('Property 4: Malformed tokens never verify', () => {
        const secret = 'test-secret-min-16-chars';
        const malformed = [
            '',                          // empty
            'nononce',                    // no dot
            '.',                          // empty nonce + empty signature
            '.signature',                 // empty nonce
            'nonce.',                     // empty signature
            'nonce.signature.extra',      // multiple dots
            '   .   ',                    // whitespace
            'nonce.INVALID_HEX_CHARS',    // non-hex signature
        ];

        for (const token of malformed) {
            expect(_verifyTokenForTesting(token, secret)).toBe(false);
        }
    });

    test('Property 5: Same nonce + same secret produces the same signature (deterministic)', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 1, maxLength: 64 }).filter(s => !s.includes('.')),
                fc.string({ minLength: 16, maxLength: 64 }),
                async (nonce, secret) => {
                    const token1 = _signTokenForTesting(nonce, secret);
                    const token2 = _signTokenForTesting(nonce, secret);
                    expect(token1).toBe(token2);
                }
            ),
            { numRuns: 50, endOnFailure: true }
        );
    });

    test('Property 6: Token format is <nonce>.<hex-hmac>', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 1, maxLength: 64 }).filter(s => !s.includes('.')),
                fc.string({ minLength: 16, maxLength: 64 }),
                async (nonce, secret) => {
                    const token = _signTokenForTesting(nonce, secret);
                    // Must contain exactly one dot
                    const dotCount = (token.match(/\./g) || []).length;
                    expect(dotCount).toBe(1);

                    const [tokenNonce, signature] = token.split('.');
                    expect(tokenNonce).toBe(nonce);
                    // Signature is a 64-char hex string (SHA-256 = 256 bits = 64 hex chars)
                    expect(signature).toMatch(/^[0-9a-f]{64}$/);
                }
            ),
            { numRuns: 50, endOnFailure: true }
        );
    });
});
