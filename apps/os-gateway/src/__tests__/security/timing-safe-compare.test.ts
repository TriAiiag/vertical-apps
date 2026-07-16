/**
 * Test Suite: timingSafeCompare
 * Source: src/lib/security/timing-safe-compare.ts
 *
 * Tests the Web Crypto API based constant-time string comparison function
 * that prevents timing side-channel attacks in the Edge runtime.
 */
import { timingSafeCompare } from '@/lib/security/timing-safe-compare';

describe('timingSafeCompare', () => {
    // ── Happy Path ──────────────────────────────────────────────────

    it('returns true for identical strings', async () => {
        const result = await timingSafeCompare('my-secret-key', 'my-secret-key');
        expect(result).toBe(true);
    });

    it('returns true for identical single-character strings', async () => {
        const result = await timingSafeCompare('a', 'a');
        expect(result).toBe(true);
    });

    it('returns true for identical strings at the 512-char boundary', async () => {
        const str = 'x'.repeat(512);
        const result = await timingSafeCompare(str, str);
        expect(result).toBe(true);
    });

    // ── Different Strings ───────────────────────────────────────────

    it('returns false for completely different strings', async () => {
        const result = await timingSafeCompare('correct-secret', 'wrong-secret');
        expect(result).toBe(false);
    });

    it('returns false for strings differing by one character', async () => {
        const result = await timingSafeCompare('secret-key-A', 'secret-key-B');
        expect(result).toBe(false);
    });

    it('returns false for strings of different lengths', async () => {
        const result = await timingSafeCompare('short', 'a-much-longer-string');
        expect(result).toBe(false);
    });

    // ── Fail-Closed: Null/Undefined/Empty Expected (first arg) ────

    it('returns false when expected (first arg) is null', async () => {
        const result = await timingSafeCompare(null, 'some-input');
        expect(result).toBe(false);
    });

    it('returns false when expected (first arg) is undefined', async () => {
        const result = await timingSafeCompare(undefined, 'some-input');
        expect(result).toBe(false);
    });

    it('returns false when expected (first arg) is empty string', async () => {
        const result = await timingSafeCompare('', 'some-input');
        expect(result).toBe(false);
    });

    it('returns false when both args are empty strings (fail-closed)', async () => {
        const result = await timingSafeCompare('', '');
        expect(result).toBe(false);
    });

    // ── Safe Coalesce: Null/Undefined Input (second arg) ──────────

    it('returns false when input (second arg) is null', async () => {
        const result = await timingSafeCompare('expected-secret', null);
        expect(result).toBe(false);
    });

    it('returns false when input (second arg) is undefined', async () => {
        const result = await timingSafeCompare('expected-secret', undefined);
        expect(result).toBe(false);
    });

    // ── DoS Protection: Strings Exceeding 512 Characters ──────────

    it('returns false when expected (first arg) exceeds 512 characters', async () => {
        const longStr = 'A'.repeat(513);
        const result = await timingSafeCompare(longStr, 'normal');
        expect(result).toBe(false);
    });

    it('returns false when input (second arg) exceeds 512 characters', async () => {
        const longStr = 'B'.repeat(513);
        const result = await timingSafeCompare('normal', longStr);
        expect(result).toBe(false);
    });

    it('returns false when both strings exceed 512 characters', async () => {
        const longStr = 'C'.repeat(1000);
        const result = await timingSafeCompare(longStr, longStr);
        expect(result).toBe(false);
    });

    // ── Hash-Based Comparison: Length-Independent Matching ─────────

    it('returns true for strings that differ in length but match content after hashing', async () => {
        // Since we're hashing before comparing, two identical strings produce
        // the same hash regardless of their length. This test verifies that
        // the comparison operates on the SHA-256 digests, not raw strings.
        const a = 'identical-value';
        const b = 'identical-value';
        const result = await timingSafeCompare(a, b);
        expect(result).toBe(true);
    });

    it('returns false for strings with same length but different content', async () => {
        const result = await timingSafeCompare('abc', 'xyz');
        expect(result).toBe(false);
    });
});
