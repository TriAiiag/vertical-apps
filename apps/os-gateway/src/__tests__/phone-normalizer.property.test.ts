/**
 * L1 Property Test — Phone Normalizer (Phase 0 #2 graduation)
 *
 * Tests normalizePhone across all common Indian phone number formats
 * + adversarial inputs (empty, letters, too short, too long, etc).
 *
 * INVARIANTS:
 *   1. All valid formats of the same number normalize to the same canonical form
 *   2. Invalid inputs return null (never throw)
 *   3. Canonical output is always exactly 10 digits starting with 6-9
 *   4. Idempotent: normalizePhone(normalizePhone(x)) === normalizePhone(x)
 *
 * Tier: L1 (property-based, deterministic, blocking).
 */

import { describe, expect, test } from '@jest/globals';
import fc from 'fast-check';
import { normalizePhone, isValidPhone, formatPhoneForDisplay } from '@/lib/customers/phone-normalizer';

describe('L1 Property: Phone Normalizer (Phase 0 #2 graduation)', () => {

    // ─────────────────────────────────────────────────────────────
    // KNOWN FORMAT TESTS (deterministic — verifies format handling)
    // ─────────────────────────────────────────────────────────────

    test('All valid formats of 9441500001 normalize to "9441500001"', () => {
        const formats = [
            '9441500001',
            '+919441500001',
            '+91 94415 00001',
            '+91-94415-00001',
            '91 94415 00001',
            '09441500001',
            '0 94415 00001',
            '  9441500001  ',
            '+91 (94415) 00001',
            '94415 00001',
            '94415-00001',
        ];

        for (const fmt of formats) {
            const result = normalizePhone(fmt);
            expect(result).toBe('9441500001');
        }
    });

    test('Different valid numbers normalize correctly', () => {
        expect(normalizePhone('+919876543210')).toBe('9876543210');
        expect(normalizePhone('07000000000')).toBe('7000000000'); // 0 stripped, starts with 7 → valid
        expect(normalizePhone('+91 63000 00000')).toBe('6300000000');
        expect(normalizePhone('9000000000')).toBe('9000000000');
    });

    // ─────────────────────────────────────────────────────────────
    // INVALID INPUT TESTS (deterministic — verifies rejection)
    // ─────────────────────────────────────────────────────────────

    test('Invalid inputs return null', () => {
        const invalid: (string | null | undefined)[] = [
            '',
            '   ',
            null,
            undefined,
            '12345',              // too short
            '123456789012345',    // too long
            'abcdefghijklmnopqrstuvwxyz',
            '+91 12345 00001',    // starts with 1 (not a mobile number)
            '+91 5441500001',    // starts with 5 (not a mobile number)

            '944150000',          // 9 digits
            '94415000010',        // 11 digits without 0 or 91 prefix → ambiguous
        ];

        for (const input of invalid) {
            expect(normalizePhone(input)).toBeNull();
        }
    });

    test('Inputs with letters return null', () => {
        expect(normalizePhone('94415000abc')).toBeNull();
        expect(normalizePhone('call-me')).toBeNull();
        expect(normalizePhone('')).toBeNull();
    });

    // ─────────────────────────────────────────────────────────────
    // PROPERTY TESTS (random — exercises edge cases across 100+ runs)
    // ─────────────────────────────────────────────────────────────

    test('Property 1: Output is always 10 digits starting with 6-9, or null', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ maxLength: 20 }),
                async (input) => {
                    const result = normalizePhone(input);
                    if (result !== null) {
                        expect(result).toMatch(/^[6-9]\d{9}$/);
                        expect(result.length).toBe(10);
                    }
                }
            ),
            { numRuns: 200, endOnFailure: true }
        );
    });

    test('Property 2: Idempotent — normalizePhone(normalizePhone(x)) === normalizePhone(x)', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ maxLength: 20 }),
                async (input) => {
                    const first = normalizePhone(input);
                    if (first !== null) {
                        const second = normalizePhone(first);
                        expect(second).toBe(first);
                    }
                }
            ),
            { numRuns: 200, endOnFailure: true }
        );
    });

    test('Property 3: Random 10-digit mobile numbers starting with 6-9 always normalize', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.integer({ min: 6000000000, max: 9999999999 }),
                async (num) => {
                    const phoneStr = String(num);
                    // All these formats should normalize back to the canonical form
                    const formats = [
                        phoneStr,
                        `+91${phoneStr}`,
                        `0${phoneStr}`,
                        `+91 ${phoneStr.slice(0,5)} ${phoneStr.slice(5)}`,
                    ];

                    for (const fmt of formats) {
                        expect(normalizePhone(fmt)).toBe(phoneStr);
                    }
                }
            ),
            { numRuns: 100, endOnFailure: true }
        );
    });

    test('Property 4: isValidPhone matches normalizePhone (non-null)', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ maxLength: 20 }),
                async (input) => {
                    const normalized = normalizePhone(input);
                    const isValid = isValidPhone(input);
                    expect(isValid).toBe(normalized !== null);
                }
            ),
            { numRuns: 200, endOnFailure: true }
        );
    });

    test('Property 5: formatPhoneForDisplay always returns +91 prefix for valid canonical', () => {
        expect(formatPhoneForDisplay('9441500001')).toBe('+91 94415 00001');
        expect(formatPhoneForDisplay('9876543210')).toBe('+91 98765 43210');
        // Invalid inputs pass through without crashing
        expect(formatPhoneForDisplay('')).toBe('');
        expect(formatPhoneForDisplay('123')).toBe('123');
    });
});
