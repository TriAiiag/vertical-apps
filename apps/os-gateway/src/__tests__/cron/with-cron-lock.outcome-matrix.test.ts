/**
 * WO-CRON-TRUTH-001 — withCronLock outcome matrix (RED-FIRST).
 *
 * Groups 1–7 of the mandatory regression matrix in issue #158 §3:
 *   1. lock busy            — NX not-acquired; handler never runs.
 *   2. acquire error        — Redis SET rejects with a normal error.
 *   3. rate limit           — Redis SET rejects with a 429-shaped error;
 *                             must NOT be interpreted as lock-busy.
 *   4. handler error        — acquired, fn throws; the ORIGINAL error must
 *                             reach the caller and never be labeled a Redis
 *                             failure.
 *   5. release error after
 *      successful handler   — fn called EXACTLY ONCE; the completed value is
 *                             PRESERVED and flagged release-uncertain; no
 *                             automatic replay of the side effect.
 *   6. handler + release
 *      both fail            — handler error is primary; release error is
 *                             preserved as secondary evidence.
 *   7. ordinary success     — value returned, lock released.
 *
 * These tests are written against the NEW discriminated-union contract and
 * FAIL against the pre-fix implementation (which returns a bare `null` for
 * lock-busy, acquire failure, handler failure and release failure alike).
 *
 * Mock strategy: the S2 shared-fake pattern — one controllable fake behind
 * `Redis.fromEnv`, re-programmed per test (with-cron-lock caches its client
 * in a module-level `_redis`).
 */

const fakeRedis: { set: jest.Mock; del: jest.Mock; eval: jest.Mock } = {
    set: jest.fn(),
    del: jest.fn(),
    eval: jest.fn(),
};

jest.mock('@upstash/redis', () => ({
    Redis: { fromEnv: () => fakeRedis },
}));

import { withCronLock } from '../../lib/cron/with-cron-lock';

/** A 429-shaped error as @upstash/redis surfaces it (status on the error). */
function rateLimitError(): Error & { status: number; statusCode: number } {
    const err = Object.assign(new Error('Upstash: rate limit exceeded (HTTP 429)'), {
        status: 429,
        statusCode: 429,
    });
    return err;
}

describe('WO-CRON-TRUTH-001 — outcome matrix (groups 1–7)', () => {
    beforeEach(() => {
        fakeRedis.set.mockReset();
        fakeRedis.del.mockReset();
        // WO-CRON-FENCE-002: release now goes through the atomic
        // compare-and-delete EVAL. Default = 1 (owned & deleted, the clean
        // release); per-test failures re-program this mock.
        fakeRedis.eval.mockReset();
        fakeRedis.eval.mockResolvedValue(1);
    });

    // ── Group 1: lock busy ─────────────────────────────────────────────────
    it('1. lock busy: handler never runs; outcome is a distinct skip, not null', async () => {
        fakeRedis.set.mockResolvedValue(false); // NX miss

        const fn = jest.fn(() => Promise.resolve('must-not-run'));
        const result = await withCronLock('cron:money', 300, fn);

        expect(fn).not.toHaveBeenCalled();
        expect(result).not.toBeNull();
        expect(result).toEqual({ status: 'skipped-lock-busy' });
        // NX + TTL semantics preserved at the client-call level
        expect(fakeRedis.set.mock.calls[0][2]).toMatchObject({ nx: true, ex: 300 });
    });

    // ── Group 2: acquire error (normal error) ──────────────────────────────
    it('2. acquire error: surfaced as infrastructure failure, never a benign skip', async () => {
        fakeRedis.set.mockRejectedValue(new Error('ECONNREFUSED partition'));

        const fn = jest.fn(() => Promise.resolve('should-not-run'));
        const result = await withCronLock('cron:money', 300, fn);

        expect(fn).not.toHaveBeenCalled();
        expect(result).toEqual({
            status: 'acquire-failed',
            error: expect.objectContaining({ message: 'ECONNREFUSED partition' }),
        });
        // The material requirement: NOT the same outcome as lock-busy.
        expect(result).not.toEqual({ status: 'skipped-lock-busy' });
    });

    // ── Group 3: rate limit (429-shaped acquire rejection) ─────────────────
    it('3. rate limit: 429-shaped SET rejection is acquire-failed, NOT lock-busy', async () => {
        fakeRedis.set.mockRejectedValue(rateLimitError());

        const fn = jest.fn(() => Promise.resolve('should-not-run'));
        const result = await withCronLock('cron:money', 300, fn);

        expect(fn).not.toHaveBeenCalled();
        expect(result).toEqual({
            status: 'acquire-failed',
            error: expect.objectContaining({ status: 429 }),
        });
        expect(result).not.toEqual({ status: 'skipped-lock-busy' });
    });

    // ── Group 4: handler error after acquisition ───────────────────────────
    it('4. handler error: ORIGINAL error propagates, never relabeled as Redis', async () => {
        fakeRedis.set.mockResolvedValue(true);
        fakeRedis.del.mockResolvedValue(true);

        const original = new Error('Razorpay refund API 500');
        const fn = jest.fn(() => Promise.reject(original));
        const result = await withCronLock('cron:money', 300, fn);

        expect(fn).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ status: 'handler-failed', error: original });
        // The error object identity itself is preserved (no wrapping, no
        // relabeling, no "Redis error" console misattribution of the throw).
        if (result.status === 'handler-failed') {
            expect(result.error).toBe(original);
        }
    });

    // ── Group 5: release error after successful handler ────────────────────
    it('5. release error after success: handler ran EXACTLY ONCE, value preserved, release flagged uncertain', async () => {
        fakeRedis.set.mockResolvedValue(true);
        fakeRedis.eval.mockRejectedValue(new Error('partition mid-release'));

        const fn = jest.fn(() => Promise.resolve('side-effect-completed'));
        const result = await withCronLock('cron:money', 300, fn);

        // Exactly one side-effecting execution — the WO's explicit assertion.
        expect(fn).toHaveBeenCalledTimes(1);
        // The completed business value is NOT discarded (pre-fix: null).
        expect(result).toEqual({
            status: 'completed-release-uncertain',
            value: 'side-effect-completed',
            releaseError: expect.objectContaining({ message: 'partition mid-release' }),
        });
    });

    it('5b. release error after success does not trigger a rerun on the next invocation while TTL holds', async () => {
        // Lock state after a failed DEL: the key still exists until TTL.
        // Model it with real NX/EX semantics over an expiry map.
        const store = new Map<string, number>();
        fakeRedis.set.mockImplementation(
            (key: string, _v: string, opts: { nx?: boolean; ex?: number }) => {
                const now = Date.now();
                const held = store.has(key) && store.get(key)! > now;
                if (opts.nx && held) return Promise.resolve(false);
                store.set(key, now + (opts.ex ?? 0) * 1000);
                return Promise.resolve(true);
            }
        );
        fakeRedis.eval.mockRejectedValue(new Error('release failed — orphan until TTL'));

        const run1 = jest.fn(() => Promise.resolve('completed-once'));
        const r1 = await withCronLock('cron:payout', 300, run1);
        expect(run1).toHaveBeenCalledTimes(1);
        expect(r1).toEqual({
            status: 'completed-release-uncertain',
            value: 'completed-once',
            releaseError: expect.anything(),
        });

        // Next invocation while the orphan holds the lock: skipped, no replay.
        const run2 = jest.fn(() => Promise.resolve('must-not-replay'));
        const r2 = await withCronLock('cron:payout', 300, run2);
        expect(run2).not.toHaveBeenCalled();
        expect(r2).toEqual({ status: 'skipped-lock-busy' });
    });

    // ── Group 6: handler AND release both fail ─────────────────────────────
    it('6. both fail: handler error is primary; release error is secondary evidence', async () => {
        fakeRedis.set.mockResolvedValue(true);
        fakeRedis.eval.mockRejectedValue(new Error('release also failed'));

        const original = new Error('escrow RPC timed out');
        const fn = jest.fn(() => Promise.reject(original));
        const result = await withCronLock('cron:money', 300, fn);

        expect(fn).toHaveBeenCalledTimes(1);
        expect(result).toEqual({
            status: 'handler-failed',
            error: original,
            releaseError: expect.objectContaining({ message: 'release also failed' }),
        });
        if (result.status === 'handler-failed') {
            expect(result.error).toBe(original); // cleanup did not mask the primary
        }
    });

    // ── Group 7: ordinary success ───────────────────────────────────────────
    it('7. ordinary success: value returned, lock released', async () => {
        fakeRedis.set.mockResolvedValue(true);

        const fn = jest.fn(() => Promise.resolve({ processed: 3 }));
        const result = await withCronLock('cron:money', 300, fn);

        expect(result).toEqual({ status: 'completed', value: { processed: 3 } });
        // WO-CRON-FENCE-002: release is an atomic compare-and-delete EVAL keyed
        // to this run's owner token — never an unconditional DEL.
        expect(fakeRedis.del).not.toHaveBeenCalled();
        expect(fakeRedis.eval).toHaveBeenCalledTimes(1);
        const [script, keys, args] = fakeRedis.eval.mock.calls[0];
        expect(script).toMatch(/redis\.call/);
        expect(script).toContain('DEL');
        expect(keys).toEqual(['cron_lock:cron:money']);
        expect(args[0]).toMatch(/^[0-9a-f]{32}$/);
    });

    // ── Fail-closed execution semantics preserved (S2 pin carried forward) ──
    it('S2 carry-forward: the handler NEVER runs unless the lock was acquired', async () => {
        // acquire failure
        fakeRedis.set.mockRejectedValue(new Error('down'));
        const a = jest.fn(() => Promise.resolve('x'));
        await withCronLock('k', 60, a);
        expect(a).not.toHaveBeenCalled();

        // lock busy
        fakeRedis.set.mockResolvedValue(false);
        const b = jest.fn(() => Promise.resolve('x'));
        await withCronLock('k', 60, b);
        expect(b).not.toHaveBeenCalled();
    });
});
