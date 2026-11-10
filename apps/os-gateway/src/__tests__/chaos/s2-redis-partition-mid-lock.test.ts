/**
 * S2 — Redis partition mid-lock (with-cron-lock fail-CLOSED semantics).
 *
 * CH-3 on #34 named S2 as unprotected: "Redis partition mid-lock" had no test
 * pinning it. The #32 debate verified the CODE fails closed on Redis-down;
 * this spec makes that a regression tripwire:
 *
 *   (a) partition AT ACQUIRE — no lock, no execution (duplicate prevention
 *       holds even when the lock service is unreachable)
 *   (b) partition AT RELEASE — the protected work ran once; its result is
 *       PRESERVED and flagged completed-release-uncertain (WO-CRON-TRUTH-001
 *       fixed the old null-discard), and the lock itself lives on in real
 *       Redis until TTL, so no duplicate run can start. Exactly the "orphan
 *       until TTL" behavior S5 extends.
 *   (c) lock HELD by another runner — execution skipped (the duplicate
 *       cron-invocation guard), with NX + TTL semantics asserted.
 *
 * Mock strategy: ONE shared controllable fake behind `Redis.fromEnv` —
 * with-cron-lock caches its client in a module-level `_redis`, so the fake
 * must be identical across tests while its behavior is re-programmed per
 * test (mockReset + mockImplementation).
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

describe('S2 — Redis partition mid-lock: withCronLock fails CLOSED', () => {
    beforeEach(() => {
        fakeRedis.set.mockReset();
        fakeRedis.del.mockReset();
        // WO-CRON-FENCE-002: release boundary is now the compare-and-delete
        // EVAL; default 1 = clean release.
        fakeRedis.eval.mockReset();
        fakeRedis.eval.mockResolvedValue(1);
    });

    it('(a) partition at acquire: acquire-failed outcome, protected work never runs', async () => {
        fakeRedis.set.mockRejectedValue(new Error('ECONNREFUSED partition'));

        const fn = jest.fn(() => Promise.resolve('should-not-run'));
        const result = await withCronLock('cron:money', 300, fn);

        // Fail-closed execution + DISTINCT infrastructure-failure outcome.
        expect(result).toEqual({
            status: 'acquire-failed',
            error: expect.objectContaining({ message: 'ECONNREFUSED partition' }),
        });
        expect(fn).not.toHaveBeenCalled();
    });

    it('(b) partition at release: work runs exactly once, result PRESERVED as completed-release-uncertain', async () => {
        fakeRedis.set.mockResolvedValue(true);
        fakeRedis.eval.mockRejectedValue(new Error('partition mid-lock'));

        const fn = jest.fn(() => Promise.resolve('did-run'));
        const result = await withCronLock('cron:money', 300, fn);

        // The run happened exactly once...
        expect(fn).toHaveBeenCalledTimes(1);
        // ...and its completed result is NO LONGER discarded (pre-fix: null).
        // The TTL remains the fallback expiry; no rerun is invited.
        expect(result).toEqual({
            status: 'completed-release-uncertain',
            value: 'did-run',
            releaseError: expect.objectContaining({ message: 'partition mid-lock' }),
        });
    });

    it('(c) lock held by a live runner: duplicate invocation skipped, NX + TTL asserted', async () => {
        fakeRedis.set.mockResolvedValue(false); // NX miss

        const fn = jest.fn(() => Promise.resolve('nope'));
        const result = await withCronLock('cron:money', 300, fn);

        // Distinct skip outcome (pre-fix: null, indistinguishable from failure).
        expect(result).toEqual({ status: 'skipped-lock-busy' });
        expect(fn).not.toHaveBeenCalled();
        // NX + TTL semantics asserted at the client call level
        const setArgs = fakeRedis.set.mock.calls[0];
        expect(setArgs[2]).toMatchObject({ nx: true, ex: 300 });
    });
});
