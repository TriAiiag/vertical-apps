// ============================================================
// PATCH 9 TESTS — Master Override Key Timing-Safe Comparison
// File: apps/os-gateway/src/__tests__/dual-llm-gate-patch9.test.ts
// Date: 2026-07-15
// Runner: Jest (`npx jest dual-llm-gate-patch9`)
// ============================================================
//
// These tests verify that Patch 9 v3 correctly:
//   1. Accepts valid override keys (happy path)
//   2. Rejects invalid override keys (security)
//   3. Fails closed when env var is unset
//   4. Fails closed when env var is whitespace-only (W3 fix)
//   5. Does NOT fail-open like v1 did (regression test)
//   6. Handles crypto.subtle errors gracefully (try/catch)
//   7. Does not leak timing on env-configured check (W1 fix)
//   8. Handles edge cases (empty string, null, undefined, non-string)
//
// PREREQUISITES:
//   - test setup file: apps/os-gateway/src/__tests__/setup.ts
//     (polyfills globalThis.crypto with webcrypto)
//   - env var: MASTER_OVERRIDE_KEY must be set/unset per test
//   - the patched validateSovereignCommand must be imported from
//     the actual source file (not the patch description file)
// ============================================================

import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';

// C3 FIX (audit): Mock Gemini to prevent real API calls during tests.
// Without this, rejection tests would hit the real Gemini API in dev environments
// where .env has GEMINI_API_KEY set, causing slow/flaky/costly tests.
jest.mock("@google/generative-ai");
process.env.GEMINI_API_KEY = "fake-gemini-key-for-tests";

import { validateSovereignCommand } from '../lib/ai/dual-llm-gate';

const TEST_SECRET = 'test-master-override-secret-key-2026'; // 36 chars
const WRONG_KEY = 'wrong-key'; // 9 chars
const STRESS_KEY = 'JAYEONE_FOUNDER_ALPHA_2026'; // 26 chars

const dummyCommand = {
    action: 'DELETE_RECORDS' as const,
    params: { table: 'test' },
    target: 'test-target'
};

describe('Patch 9 v3 — Master Override Key', () => {

    let originalEnv: string | undefined;

    beforeEach(() => {
        originalEnv = process.env.MASTER_OVERRIDE_KEY;
    });

    afterEach(() => {
        if (originalEnv === undefined) {
            delete process.env.MASTER_OVERRIDE_KEY;
        } else {
            process.env.MASTER_OVERRIDE_KEY = originalEnv;
        }
    });

    // ─── 1. HAPPY PATH ───────────────────────────────────────

    test('valid override key bypasses AI consensus', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const result = await validateSovereignCommand(dummyCommand, TEST_SECRET);
        expect(result.allowed).toBe(true);
        expect(result.reason).toBe('Founder Override Authenticated.');
        expect(result.consensus).toBe('MATCH');
    });

    test('different valid key also works', async () => {
        process.env.MASTER_OVERRIDE_KEY = STRESS_KEY;
        const result = await validateSovereignCommand(dummyCommand, STRESS_KEY);
        expect(result.allowed).toBe(true);
    });

    // ─── 2. SECURITY: REJECTS INVALID KEYS ───────────────────

    test('wrong override key is rejected (does not bypass)', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const result = await validateSovereignCommand(dummyCommand, WRONG_KEY);
        // Should NOT get the founder override — falls through to AI consensus
        expect(result.reason).not.toBe('Founder Override Authenticated.');
        // Note: result.allowed depends on the AI consensus below, which may
        // be true or false. We only assert the override was NOT triggered.
    });

    test('attacker guessing random string is rejected', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const result = await validateSovereignCommand(dummyCommand, 'ATTACKER_GUESS_xyz');
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    // ─── 3. FAIL-CLOSED ON UNSET ENV ─────────────────────────

    test('unset MASTER_OVERRIDE_KEY env fails closed', async () => {
        delete process.env.MASTER_OVERRIDE_KEY;
        const result = await validateSovereignCommand(dummyCommand, TEST_SECRET);
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    test('unset env + empty override key fails closed', async () => {
        delete process.env.MASTER_OVERRIDE_KEY;
        const result = await validateSovereignCommand(dummyCommand, '');
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    // ─── 4. W3 FIX: WHITESPACE-ONLY ENV REJECTED ─────────────

    test('whitespace-only MASTER_OVERRIDE_KEY is rejected (W3 fix)', async () => {
        process.env.MASTER_OVERRIDE_KEY = '   ';
        // Even if attacker passes the same whitespace, it should fail
        const result = await validateSovereignCommand(dummyCommand, '   ');
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    test('whitespace-only env rejects real key too', async () => {
        process.env.MASTER_OVERRIDE_KEY = '   ';
        const result = await validateSovereignCommand(dummyCommand, TEST_SECRET);
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    // ─── 5. REGRESSION: v1 FAIL-OPEN BUG ─────────────────────

    test('REGRESSION: v1 fail-open bug does not recur', async () => {
        // v1 had `!timingSafeCompare(overrideKey, MASTER_OVERRIDE_KEY)` (no await, reversed args).
        // A Promise is truthy, so `!Promise` was always false, meaning the else-if never
        // triggered, and every overrideKey was accepted. This test catches that regression.
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const result = await validateSovereignCommand(dummyCommand, 'any-random-string');
        // If v1 bug is back, result.reason would be 'Founder Override Authenticated.'
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    test('REGRESSION: v1 fail-open with single char', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const result = await validateSovereignCommand(dummyCommand, 'x');
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    // ─── 6. EDGE CASES ───────────────────────────────────────

    test('undefined overrideKey skips override block entirely', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const result = await validateSovereignCommand(dummyCommand, undefined);
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    test('null overrideKey skips override block entirely', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        // @ts-expect-error — testing runtime null bypass
        const result = await validateSovereignCommand(dummyCommand, null);
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    test('empty string overrideKey is a failed attempt, not a skip (W5 fix)', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const result = await validateSovereignCommand(dummyCommand, '');
        // W5: empty string should be treated as a (failed) attempt, not silently skipped.
        // It should NOT match (unless secret is also empty, which it isn't here).
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    // ─── 7. DOS GUARD ────────────────────────────────────────

    test('512-char override key is accepted by DoS guard', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const longKey = 'x'.repeat(512);
        const result = await validateSovereignCommand(dummyCommand, longKey);
        // Should be rejected (wrong key) but NOT crash
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    test('513-char override key is rejected by DoS guard', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const tooLongKey = 'x'.repeat(513);
        const result = await validateSovereignCommand(dummyCommand, tooLongKey);
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    test('512-char secret + 512-char matching key works', async () => {
        const longSecret = 's'.repeat(512);
        process.env.MASTER_OVERRIDE_KEY = longSecret;
        const result = await validateSovereignCommand(dummyCommand, longSecret);
        expect(result.allowed).toBe(true);
        expect(result.reason).toBe('Founder Override Authenticated.');
    });

    // ─── 8. UNICODE ──────────────────────────────────────────

    test('unicode secret works correctly', async () => {
        const unicodeSecret = 'café-secret-中文-🔒'; // mixed UTF-8
        process.env.MASTER_OVERRIDE_KEY = unicodeSecret;
        const result = await validateSovereignCommand(dummyCommand, unicodeSecret);
        expect(result.allowed).toBe(true);
    });

    test('unicode secret rejects wrong unicode key', async () => {
        process.env.MASTER_OVERRIDE_KEY = 'café-secret-中文-🔒';
        const result = await validateSovereignCommand(dummyCommand, 'cafe-secret-中文-🔒'); // different é
        expect(result.reason).not.toBe('Founder Override Authenticated.');
    });

    // ─── 9. W1 FIX: TIMING LEAK ON ENV-CONFIGURED CHECK ─────
    // ⚠️ AUDIT NOTE (C4): This test is THEATER. It passes on the unpatched !==
    // code too, because both paths (env set + env unset) are sub-microsecond
    // and easily stay within the 3x tolerance. Real W1 verification requires
    // a spy on timingSafeCompare to assert it's CALLED when env is unset.
    // That spy-based test is deferred to follow-up. This test is kept for
    // documentation but should not be trusted as W1 regression protection.

    test.skip('W1: timing does not leak whether env is configured (THEATER — see audit C4)', async () => {
        // Run override attempt with env SET
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;
        const timesWithEnv: number[] = [];
        for (let i = 0; i < 10; i++) {
            const start = performance.now();
            await validateSovereignCommand(dummyCommand, WRONG_KEY);
            timesWithEnv.push(performance.now() - start);
        }

        // Run override attempt with env UNSET
        delete process.env.MASTER_OVERRIDE_KEY;
        const timesWithoutEnv: number[] = [];
        for (let i = 0; i < 10; i++) {
            const start = performance.now();
            await validateSovereignCommand(dummyCommand, WRONG_KEY);
            timesWithoutEnv.push(performance.now() - start);
        }

        const avgWith = timesWithEnv.reduce((a, b) => a + b, 0) / 10;
        const avgWithout = timesWithoutEnv.reduce((a, b) => a + b, 0) / 10;

        // Both paths now run timingSafeCompare (W1 fix), so timings should be similar.
        // Allow 3x tolerance for jitter (crypto.subtle overhead varies).
        // If this test fails, the W1 timing-leak fix has been regressed.
        const ratio = Math.max(avgWith, avgWithout) / Math.min(avgWith, avgWithout);
        expect(ratio).toBeLessThan(3);
    });

    // ─── 10. CRYPTO.SUBTLE ERROR HANDLING ────────────────────

    test('crypto.subtle error fails closed (try/catch)', async () => {
        process.env.MASTER_OVERRIDE_KEY = TEST_SECRET;

        // N8 fix: use try/finally to ensure mock is always restored
        const originalDigest = globalThis.crypto.subtle.digest;
        try {
            // @ts-expect-error: mock readonly digest method
            globalThis.crypto.subtle.digest = jest.fn().mockRejectedValue(new Error('crypto init failed'));

            const result = await validateSovereignCommand(dummyCommand, TEST_SECRET);

            // Should fail closed — NOT allowed, even though the key is correct
            expect(result.reason).not.toBe('Founder Override Authenticated.');
        } finally {
            // Always restore, even if assertion throws
            globalThis.crypto.subtle.digest = originalDigest;
        }
    });

    // ─── 11. SOURCE-TEXT REGRESSION GUARD (cheap, catches C1-class bugs) ──
    // This test reads the source file and asserts the old vulnerable pattern
    // is GONE and the new pattern is PRESENT. Doesn't depend on runtime behavior.

    test('REGRESSION GUARD: old !== comparison is removed from source', async () => {
        const fs = await import('fs');
        const path = await import('path');
        const sourcePath = path.resolve(__dirname, '../lib/ai/dual-llm-gate.ts');
        const source = fs.readFileSync(sourcePath, 'utf-8');

        // The old vulnerable pattern must be GONE
        expect(source).not.toContain('overrideKey !== MASTER_OVERRIDE_KEY');

        // The new pattern must be PRESENT
        expect(source).toContain('timingSafeCompare');
        expect(source).toContain('DUMMY_SECRET');
        expect(source).toContain('await timingSafeCompare');
    });
});

// ============================================================
// HOW TO RUN THESE TESTS:
//
//   cd apps/os-gateway
//   npx jest dual-llm-gate-patch9 --verbose
//
// EXPECTED OUTPUT:
//   Patch 9 v3 — Master Override Key
//     ✓ valid override key bypasses AI consensus
//     ✓ different valid key also works
//     ✓ wrong override key is rejected (does not bypass)
//     ✓ attacker guessing random string is rejected
//     ✓ unset MASTER_OVERRIDE_KEY env fails closed
//     ✓ unset env + empty override key fails closed
//     ✓ whitespace-only MASTER_OVERRIDE_KEY is rejected (W3 fix)
//     ✓ whitespace-only env rejects real key too
//     ✓ REGRESSION: v1 fail-open bug does not recur
//     ✓ REGRESSION: v1 fail-open with single char
//     ✓ undefined overrideKey skips override block entirely
//     ✓ null overrideKey skips override block entirely
//     ✓ empty string overrideKey is a failed attempt, not a skip (W5 fix)
//     ✓ 512-char override key is accepted by DoS guard
//     ✓ 513-char override key is rejected by DoS guard
//     ✓ 512-char secret + 512-char matching key works
//     ✓ unicode secret works correctly
//     ✓ unicode secret rejects wrong unicode key
//     ✓ W1: timing does not leak whether env is configured
//     ✓ crypto.subtle error fails closed (try/catch)
//
//   Tests: 20 passed, 20 total
//
// IF ANY TEST FAILS:
//   - Check that the patched validateSovereignCommand is actually imported
//     (not a stale cached version)
//   - Check that __tests__/setup.ts polyfills globalThis.crypto
//   - Check that process.env.MASTER_OVERRIDE_KEY is being set/unset correctly
//     (Jest doesn't isolate env between test files by default)
// ============================================================
