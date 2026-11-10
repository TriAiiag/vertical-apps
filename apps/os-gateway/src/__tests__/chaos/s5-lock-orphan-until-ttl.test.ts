/**
 * S5 — Lock orphan-until-TTL after a mid-transaction crash.
 *
 * Two pins:
 *   S5a (unit, PIN): when a lock holder dies mid-transaction (release never
 *   happens), the orphaned lock keeps blocking duplicate runs until its TTL
 *   expires — and only then does the next invocation acquire. Uses the REAL
 *   with-cron-lock against a fake Redis with real NX/EX semantics (TTL
 *   advanced via a manual clock).
 *   S5b (route, PIN): the payout-reconciliation cron — the stale-tail
 *   backstop named in GAP-1 — actually queries escrow_ledger for stale
 *   PAYOUT rows with a created_at=lt.<window> filter. Pinned by capturing
 *   the Supabase REST URL the route issues (MSW).
 *
 * Mock strategy: the shared controllable fake behind `Redis.fromEnv` (same
 * pattern as S2 — with-cron-lock caches its client module-level, so the fake
 * must persist across the whole file while its behavior is re-programmed).
 */

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';
process.env.CRON_SECRET = 'test-cron-secret';

const fakeRedis: { set: jest.Mock; del: jest.Mock; eval: jest.Mock } = {
    set: jest.fn(),
    del: jest.fn(),
    eval: jest.fn(),
};

jest.mock('@upstash/redis', () => ({
    Redis: { fromEnv: () => fakeRedis },
}));

// The reconciliation route's telemetry client — neutralized for the pin.
jest.mock('@/lib/posthog-node', () => ({ default: null }));

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { withCronLock } from '../../lib/cron/with-cron-lock';
import { GET as payoutReconciliation } from '../../app/api/cron/payout-reconciliation/route';

// ─── S5a: orphan blocks until TTL ────────────────────────────────────────────

describe('S5a — orphaned lock (crash mid-transaction) blocks duplicates until TTL', () => {
    it('holds the orphan for the full TTL, then the next run acquires', async () => {
        // Real NX/EX semantics over an expiry map (manual clock)
        const store = new Map<string, number>(); // key -> expiry epoch ms
        fakeRedis.set.mockImplementation((key: string, _value: string, opts: { nx?: boolean; ex?: number }) => {
            const now = Date.now();
            const held = store.has(key) && store.get(key)! > now;
            if (opts.nx && held) return Promise.resolve(false); // orphan still holds it
            store.set(key, now + (opts.ex ?? 0) * 1000);
            return Promise.resolve(true);
        });
        // Run 1 acquires, work succeeds, but the process dies BEFORE release:
        // the compare-and-delete EVAL rejects — simulating the crash (release
        // never ran). (WO-CRON-FENCE-002: release boundary is the EVAL.)
        fakeRedis.eval.mockRejectedValue(new Error('SIGKILL mid-transaction — release never ran'));

        const work1 = jest.fn(() => Promise.resolve('ran-once'));
        const r1 = await withCronLock('cron:payout', 300, work1);
        expect(work1).toHaveBeenCalledTimes(1);
        // WO-CRON-TRUTH-001: the completed result is PRESERVED and flagged
        // release-uncertain (pre-fix: null — the result was lost to the crash).
        expect(r1).toEqual({
            status: 'completed-release-uncertain',
            value: 'ran-once',
            releaseError: expect.anything(),
        });

        // Run 2 fires immediately: the ORPHAN still holds the lock → skipped
        const work2 = jest.fn(() => Promise.resolve('must-not-run'));
        const r2 = await withCronLock('cron:payout', 300, work2);
        expect(work2).not.toHaveBeenCalled();
        expect(r2).toEqual({ status: 'skipped-lock-busy' });

        // TTL elapses (cron:payout held 300s in reality — clock advanced here)
        // Simulate: expire by re-dating the stored expiry into the past.
        for (const [k, v] of store) store.set(k, v - 301_000);
        // The crash is over: release works again for the resumed run
        fakeRedis.eval.mockResolvedValue(1);

        // Run 3 acquires the expired lock and the work resumes
        const work3 = jest.fn(() => Promise.resolve('resumed'));
        const r3 = await withCronLock('cron:payout', 300, work3);
        expect(work3).toHaveBeenCalledTimes(1);
        expect(r3).toEqual({ status: 'completed', value: 'resumed' });
    });
});

// ─── S5b: reconciliation stale-sweep pin ─────────────────────────────────────

const capturedUrls: string[] = [];

const server = setupServer(
    http.get('https://mocked-project.supabase.co/rest/v1/escrow_ledger', ({ request: req }) => {
        capturedUrls.push(req.url.toString());
        return HttpResponse.json([]); // no stale rows — we pin the QUERY, not the rows
    })
);

beforeAll(() => {
    // Real lock path for the route: acquire succeeds, release succeeds
    fakeRedis.set.mockResolvedValue(true);
    fakeRedis.eval.mockResolvedValue(1);
    server.listen({ onUnhandledRequest: 'bypass' });
});
afterEach(() => {
    server.resetHandlers();
    capturedUrls.length = 0;
});
afterAll(() => server.close());

describe('S5b — payout-reconciliation sweeps stale PAYOUT rows with a freshness window', () => {
    it('queries escrow_ledger for INITIATED/PROCESSING payouts older than the window', async () => {
        const req = new Request('http://localhost/api/cron/payout-reconciliation', {
            headers: { authorization: 'Bearer test-cron-secret' },
        });
        const res = await payoutReconciliation(req as any);

        expect(res.status).toBe(200);
        expect(capturedUrls.length).toBeGreaterThanOrEqual(1);
        const url = capturedUrls[0];
        // The stale-window filter exists and targets PAYOUT-type escrow rows
        expect(url).toContain('type=eq.PAYOUT');
        expect(url).toContain('created_at=lt.');
        expect(url.toLowerCase()).toContain('initiated');
    });
});
