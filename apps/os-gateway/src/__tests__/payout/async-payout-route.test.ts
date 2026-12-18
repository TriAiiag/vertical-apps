/**
 * Async payout queue — route orchestration pins (issue #35, Option A).
 *
 * These are ROUTE-level tests: MSW stands in for the Supabase REST/RPC
 * transport with the REAL supabase-js client (no module-level client mock),
 * so the exact RPC names, payloads, and PATCH bodies are pinned end-to-end.
 *
 * The DB-level semantics (FOR UPDATE SKIP LOCKED disjointness, exactly-once
 * crash/resume, stale reclaim, retry ceiling at the claim layer) live in
 * .agents/evals/behavioral/tests/test_async_payout_queue.py — they need a
 * real Postgres and are DB-gated there.
 *
 * Tripwire map (issue #35 "Tripwires this ships"):
 *   1. Exactly-once  → behavioral eval (DB) + replay-count pin here
 *   2. Concurrency   → behavioral eval (DB)
 *   3. Retry ceiling → FAILED-at-3 pin here (route mirror of process-refunds)
 *                      + claim-side ceiling in behavioral eval
 *   4. Stale reclaim → behavioral eval (DB)
 */

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';
process.env.CRON_SECRET = 'test-cron-secret';

// Capture the lock key/TTL the route requests — pins the C-3 lesson
// (TTL must EXCEED the 5-min stale-reclaim window inside the claim RPC).
const mockLockCalls: Array<[string, number]> = [];
jest.mock('@/lib/cron/with-cron-lock', () => ({
    withCronLock: (key: string, ttl: number, fn: () => Promise<unknown>) => {
        mockLockCalls.push([key, ttl]);
        return fn().then((value) => ({ status: 'completed', value }));
    },
}));

// Route module reads ENABLE_TCS at import time (FEATURE_FLAGS is a const),
// so the enabled route is loaded inside isolateModules AFTER env is set.
let GET: (req: any) => Promise<Response>;

// ─── MSW transport capture ───────────────────────────────────────────────────

const claimCalls: any[] = [];        // one entry per claim RPC POST
const settleBodies: any[] = [];      // settle RPC payloads
const payoutPatches: any[] = [];     // failure-path PATCH bodies
let claimQueue: any[] = [];          // FIFO of claim responses (null = drained)
let settleResponse: any = { replayed: false, payout_id: 'payout-1', tcs_deducted: 0, net_amount: 0 };
let farmerRow: any = { pan_number: 'ABCDE1234F', cumulative_turnover: 0 };
let farmerError: boolean = false;
let claimError: boolean = false;
let settleError: boolean = false;

const server = setupServer(
    // claim_payout_for_processing RPC — drains claimQueue
    http.post('https://mocked-project.supabase.co/rest/v1/rpc/claim_payout_for_processing', () => {
        claimCalls.push({ call: claimCalls.length });
        if (claimError) return HttpResponse.json({ message: 'rpc dropped' }, { status: 500 });
        const job = claimQueue.length > 0 ? claimQueue.shift() : null;
        return HttpResponse.json(job); // null → queue drained
    }),
    // settle_payout_tcs RPC — captures payload
    http.post('https://mocked-project.supabase.co/rest/v1/rpc/settle_payout_tcs', ({ request: req }) => {
        return req.json().then((body: any) => {
            settleBodies.push(body);
            if (settleError) return HttpResponse.json({ message: 'settle boom' }, { status: 500 });
            return HttpResponse.json(settleResponse);
        });
    }),
    // farmers read (PostgREST single-row GET — .single() returns an object)
    http.get('https://mocked-project.supabase.co/rest/v1/farmers', () => {
        if (farmerError) return HttpResponse.json({ message: 'farmer fetch failed' }, { status: 500 });
        return HttpResponse.json(farmerRow);
    }),
    // payouts failure-path PATCH (retry/FAILED transitions)
    http.patch('https://mocked-project.supabase.co/rest/v1/payouts', ({ request: req }) => {
        return req.json().then((body: any) => {
            payoutPatches.push(body);
            return new HttpResponse(null, { status: 204 });
        });
    })
);

beforeAll(() => {
    process.env.ENABLE_TCS = 'true';
    jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const route = require('../../app/api/cron/payout/route');
        GET = route.GET;
    });
    server.listen({ onUnhandledRequest: 'bypass' });
});
afterEach(() => {
    server.resetHandlers();
    claimCalls.length = 0;
    settleBodies.length = 0;
    payoutPatches.length = 0;
    claimQueue = [];
    settleResponse = { replayed: false, payout_id: 'payout-1', tcs_deducted: 0, net_amount: 0 };
    farmerRow = { pan_number: 'ABCDE1234F', cumulative_turnover: 0 };
    farmerError = false;
    claimError = false;
    settleError = false;
});
afterAll(() => server.close());

const payoutJob = (id: string, retryCount = 0, amount = 100000) => ({
    id,
    farmer_id: 'farmer-1',
    amount,
    status: 'PROCESSING',
    retry_count: retryCount,
});

const authedReq = () =>
    new Request('http://localhost/api/cron/payout', {
        headers: { authorization: 'Bearer test-cron-secret' },
    });

// ─── Pins ────────────────────────────────────────────────────────────────────

describe('async payout route — flag gate', () => {
    it('HELD_FOR_COMPLIANCE when ENABLE_TCS is off: no claim RPC is ever fired', async () => {
        const saved = process.env.ENABLE_TCS;
        let flagOffGet: (req: any) => Promise<Response>;
        process.env.ENABLE_TCS = 'false';
        jest.isolateModules(() => {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            flagOffGet = require('../../app/api/cron/payout/route').GET;
        });
        process.env.ENABLE_TCS = saved;

        const res = await flagOffGet!(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.status).toBe('HELD_FOR_COMPLIANCE');
        expect(claimCalls.length).toBe(0); // GP-5 gate: flag off = zero queue traffic
    });
});

describe('async payout route — drain semantics', () => {
    it('claims items one at a time until the queue drains, settling each atomically', async () => {
        claimQueue = [payoutJob('payout-1'), payoutJob('payout-2')];

        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();

        // 2 jobs + 1 drained-null probe = 3 claim RPCs
        expect(claimCalls.length).toBe(3);
        expect(settleBodies.length).toBe(2);

        // Settle payload shape: full TCS result + FY + quarter + PAN flag
        expect(settleBodies[0]).toMatchObject({
            p_payout_id: 'payout-1',
            p_financial_year: expect.stringMatching(/^FY\d{4}-\d{2}$/),
            p_financial_quarter: expect.stringMatching(/^Q[1-4]$/),
            p_pan_provided: true,
        });
        // cumulative turnover advanced by the payout amount (100000 paise)
        expect(settleBodies[0].p_cumulative_turnover).toBe(100000);

        // API contract preserved (old consumers read processed_count/payouts)
        expect(body.status).toBe('success');
        expect(body.processed_count).toBe(2);
        expect(body.replayed_count).toBe(0);
        expect(body.payouts.map((p: any) => p.payout_id)).toEqual(['payout-1', 'payout-2']);
    });

    it('replays are counted and surfaced, not double-settled', async () => {
        claimQueue = [payoutJob('payout-1')];
        settleResponse = { replayed: true, payout_id: 'payout-1', tcs_deducted: 5, net_amount: 99995 };

        const res = await GET(authedReq());
        const body = await res.json();

        expect(settleBodies.length).toBe(1);
        expect(body.replayed_count).toBe(1);
        expect(body.payouts[0].replayed).toBe(true);
        expect(body.payouts[0].tcs_deducted).toBe(5); // authoritative RPC value
    });

    it('drain cap: at most 50 claims per invocation (parity with the old limit(50))', async () => {
        claimQueue = Array.from({ length: 120 }, (_, i) => payoutJob(`payout-${i}`));

        const res = await GET(authedReq());
        const body = await res.json();

        expect(claimCalls.length).toBe(50);
        expect(settleBodies.length).toBe(50);
        expect(body.processed_count).toBe(50);
    });
});

describe('async payout route — failure semantics', () => {
    it('claim RPC failure fails LOUD: 500, never a false-green idle (Round-10 F1 lesson)', async () => {
        claimError = true;

        const res = await GET(authedReq());
        expect(res.status).toBe(500);
        const body = await res.json();
        expect(body.error).toContain('claim');
    });

    it('per-item failure → PENDING + retry_count+1 + error_message; the drain loop continues', async () => {
        claimQueue = [payoutJob('payout-1', 0), payoutJob('payout-2', 0)];
        farmerError = true; // both items fail at farmer fetch — pin the retry writes

        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();

        // Both items attempted, both written as attempt-1 retries
        expect(payoutPatches.length).toBe(2);
        for (const patch of payoutPatches) {
            expect(patch.status).toBe('PENDING');
            expect(patch.retry_count).toBe(1);
            expect(patch.error_message).toBeTruthy();
            expect(patch.updated_at).toBeTruthy(); // lease reset on retry
        }
        expect(body.processed_count).toBe(0);
        // The queue was still drained to the end (2 claims consumed + null probe)
        expect(claimCalls.length).toBe(3);
    });

    it('retry ceiling: third failure marks FAILED with error_message (no 4th attempt)', async () => {
        claimQueue = [payoutJob('payout-1', 2)]; // already at attempt 2 of 3
        settleError = true;

        const res = await GET(authedReq());
        expect(res.status).toBe(200);

        expect(payoutPatches.length).toBe(1);
        const patch = payoutPatches[0];
        expect(patch.status).toBe('FAILED');
        expect(patch.retry_count).toBe(3);
        expect(patch.error_message).toContain('settle');
    });
});

describe('async payout route — lock discipline', () => {
    it('requests the cron lock with a TTL exceeding the 5-min stale-reclaim window (C-3 lesson)', async () => {
        claimQueue = [];
        await GET(authedReq());

        expect(mockLockCalls.length).toBeGreaterThan(0);
        const [key, ttl] = mockLockCalls[mockLockCalls.length - 1];
        expect(key).toBe('cron:payout');
        expect(ttl).toBeGreaterThan(300); // 360 > 300s reclaim window
    });
});
