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
 *       discarded (documented semantic: the caller sees null) but the lock
 *       itself lives on in real Redis until TTL, so no duplicate run can
 *       start. Exactly the "orphan until TTL" behavior S5 extends.
 *   (c) lock HELD by another runner — execution skipped (the duplicate
 *       cron-invocation guard), with NX + TTL semantics asserted.
 *
 * Mock strategy: ONE shared controllable fake behind `Redis.fromEnv` —
 * with-cron-lock caches its client in a module-level `_redis`, so the fake
 * must be identical across tests while its behavior is re-programmed per
 * test (mockReset + mockImplementation).
 */

const fakeRedis: { set: jest.Mock; del: jest.Mock } = {
    set: jest.fn(),
    del: jest.fn(),
};

jest.mock('@upstash/redis', () => ({
    Redis: { fromEnv: () => fakeRedis },
}));

import { withCronLock } from '../../lib/cron/with-cron-lock';

describe('S2 — Redis partition mid-lock: withCronLock fails CLOSED', () => {
    beforeEach(() => {
        fakeRedis.set.mockReset();
        fakeRedis.del.mockReset();
    });

    it('(a) partition at acquire: returns null, protected work never runs', async () => {
        fakeRedis.set.mockRejectedValue(new Error('ECONNREFUSED partition'));

        const fn = jest.fn(() => Promise.resolve('should-not-run'));
        const result = await withCronLock('cron:money', 300, fn);

        expect(result).toBeNull();
        expect(fn).not.toHaveBeenCalled();
    });

    it('(b) partition at release: work runs exactly once, result discarded (null), no crash', async () => {
        fakeRedis.set.mockResolvedValue(true);
        fakeRedis.del.mockRejectedValue(new Error('partition mid-lock'));

        const fn = jest.fn(() => Promise.resolve('did-run'));
        const result = await withCronLock('cron:money', 300, fn);

        // The run happened exactly once...
        expect(fn).toHaveBeenCalledTimes(1);
        // ...but its result is lost — the documented cost of fail-closed.
        expect(result).toBeNull();
    });

    it('(c) lock held by a live runner: duplicate invocation skipped, NX + TTL asserted', async () => {
        fakeRedis.set.mockResolvedValue(false); // NX miss

        const fn = jest.fn(() => Promise.resolve('nope'));
        const result = await withCronLock('cron:money', 300, fn);

        expect(result).toBeNull();
        expect(fn).not.toHaveBeenCalled();
        // NX + TTL semantics asserted at the client call level
        const setArgs = fakeRedis.set.mock.calls[0];
        expect(setArgs[2]).toMatchObject({ nx: true, ex: 300 });
    });
});
