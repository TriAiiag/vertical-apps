/**
 * A1 (issue #55, approved Design A′) — payout-digest route orchestration pins.
 *
 * ROUTE-level tests: MSW stands in for the Supabase REST/RPC transport with
 * the REAL supabase-js client (the release-escrow-route.test.ts pattern),
 * the REAL withCronMonitoring (its cron_runs writes are pinned through MSW
 * too), and the REAL NotificationSender whose WhatsApp leg is mocked at the
 * integration boundary — so the template construction (name, language,
 * DPDP-minimal parameters) is pinned END-TO-END through the real sender.
 *
 * DB-level semantics (anti-join coverage, takeover predicate, anti-orphan
 * guarantees, REVOKE law) live in a1-migration-contract.test.ts and the
 * live-DB verification pass — they need a real Postgres.
 *
 * Tripwire map (Round 2 §5 as approved):
 *   T1  batching            → 3 payouts aggregated into EXACTLY 1 send
 *   T2  claim-first mutex   → a second same-day run claims nothing → 0 sends
 *   T4  net-amount total    → the send carries the claimed total (net shape
 *                             is pinned in the migration contract)
 *   T5  DPDP minimality     → template parameters carry ONLY rupees + count
 *   +   dormancy gate       → envs unset → no claims, no attempts burned
 *   +   per-farmer isolation→ one refused send never stops the pass (207)
 *   +   fail-loud claim     → dropped claim RPC = 500, never false-green
 *   +   lock/TTL pins       → cron:payout-digest @ 300s
 */

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';
process.env.CRON_SECRET = 'test-cron-secret';

// Capture the lock key/TTL the route requests (release-escrow precedent).
const mockLockCalls: Array<[string, number]> = [];
let lockRefused = false;
jest.mock('@/lib/cron/with-cron-lock', () => ({
    withCronLock: (key: string, ttl: number, fn: () => Promise<unknown>) => {
        mockLockCalls.push([key, ttl]);
        if (lockRefused) return Promise.resolve({ status: 'skipped-lock-busy' });
        return fn().then((value) => ({ status: 'completed', value }));
    },
}));

// WhatsApp integration mocked at the boundary: the REAL NotificationSender
// builds the template payload — what lands here is exactly what the real
// send path would hand to Meta.
jest.mock('@/lib/integrations/whatsapp', () => ({
    sendWhatsAppMessage: jest.fn(),
}));

import { sendWhatsAppMessage } from '@/lib/integrations/whatsapp';

const mockedSend = sendWhatsAppMessage as jest.MockedFunction<typeof sendWhatsAppMessage>;

let GET: (req: any) => Promise<Response>;

const todayUTC = () => new Date().toISOString().slice(0, 10);

const claimBodies: any[] = [];
const markBodies: any[] = [];
const cronRunInserts: any[] = [];
const cronRunUpdates: any[] = [];

const farmerBatch = [
    {
        farmer_id: 'f-1',
        phone: '919800000001',
        total_net_paise: 125000, // ₹1,250 — 3 payouts aggregated
        order_count: 3,
        covered_payout_ids: ['p-1', 'p-2', 'p-3'],
    },
];

let claimQueue: any[] = [];
let claimError = false;
let markError = false;
let markReturnsFalse = false;

const server = setupServer(
    // withCronMonitoring start-row insert (real wrapper, real client)
    http.post('https://mocked-project.supabase.co/rest/v1/cron_runs', ({ request: req }) => {
        return req.json().then((body: any) => {
            cronRunInserts.push(body);
            return HttpResponse.json({ id: 'run-1' });
        });
    }),
    // withCronMonitoring completion update
    http.patch('https://mocked-project.supabase.co/rest/v1/cron_runs', ({ request: req }) => {
        return req.json().then((body: any) => {
            cronRunUpdates.push(body);
            return HttpResponse.json([]);
        });
    }),
    http.post('https://mocked-project.supabase.co/rest/v1/rpc/claim_payout_digest_batch', ({ request: req }) => {
        return req.json().then((body: any) => {
            claimBodies.push(body);
            if (claimError) return HttpResponse.json({ message: 'claim dropped' }, { status: 500 });
            const next = claimQueue.length > 0 ? claimQueue.shift() : [];
            return HttpResponse.json(next);
        });
    }),
    http.post('https://mocked-project.supabase.co/rest/v1/rpc/mark_payout_digest_sent', ({ request: req }) => {
        return req.json().then((body: any) => {
            markBodies.push(body);
            if (markError) return HttpResponse.json({ message: 'mark boom' }, { status: 500 });
            if (markReturnsFalse) return HttpResponse.json(false);
            return HttpResponse.json(true);
        });
    }),
    // #60 review fix 3 (SRE veto): stub the route-guards audit fetch
    // (POST /api/logs) — msw v2's passthrough actually connects where v1's
    // never resolved within the suite lifetime, so the unauthorized-cron
    // tests surfaced ECONNREFUSED console noise (verified pre-fix on this
    // branch). The audit trail is not this suite's subject.
    http.post('*/api/logs', () => HttpResponse.json({}))
);

beforeAll(() => {
    jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const route = require('../../app/api/cron/payout-digest/route');
        GET = route.GET;
    });
    server.listen({ onUnhandledRequest: 'bypass' });
});

beforeEach(() => {
    process.env.WHATSAPP_CLOUD_TOKEN = 'test-wa-token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = 'test-wa-phone-id';
    mockedSend.mockReset().mockResolvedValue(true);
});

afterEach(() => {
    server.resetHandlers();
    claimBodies.length = 0;
    markBodies.length = 0;
    cronRunInserts.length = 0;
    cronRunUpdates.length = 0;
    claimQueue = [];
    claimError = false;
    markError = false;
    markReturnsFalse = false;
    lockRefused = false;
    mockLockCalls.length = 0;
});
afterAll(() => server.close());

const authedReq = () => new Request('http://localhost:3000/api/cron/payout-digest', {
    headers: { authorization: 'Bearer test-cron-secret' },
});

describe('GET /api/cron/payout-digest (A1 — Design A′)', () => {
    it('T1 — batches a farmer-day into EXACTLY one template send and marks sent', async () => {
        claimQueue = [farmerBatch];
        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();

        // Exactly one send for the whole farmer-day (wallet-drain answer)
        expect(mockedSend).toHaveBeenCalledTimes(1);

        // The send rides the TEMPLATE path (R-1) with DPDP-minimal params
        const payload = mockedSend.mock.calls[0][0];
        expect(payload.to).toBe('919800000001');
        expect(payload.template.name).toBe('escrow_release_digest');
        expect(payload.template.language).toEqual({ code: 'te' });
        // T5: parameters carry ONLY the farmer's own aggregates
        expect(payload.template.components[0].parameters).toEqual([
            { type: 'text', text: '1,250' },
            { type: 'text', text: '3' },
        ]);

        // Claim payload pins: date lane, cold-start cutoff, batch cap
        expect(claimBodies).toEqual([
            {
                p_digest_date: todayUTC(),
                p_cold_start_cutoff: '2026-09-16T00:00:00Z',
                p_limit: 100,
            },
        ]);

        // Mark-sent payload pins: idempotent mark with the same farmer-day
        expect(markBodies).toEqual([
            { p_farmer_id: 'f-1', p_digest_date: todayUTC() },
        ]);

        expect(body.status).toBe('success');
        expect(body.sent_count).toBe(1);
        expect(body.claimed_count).toBe(1);
    });

    it('T2 — a second same-day run claims nothing → zero sends (claim-first mutex)', async () => {
        claimQueue = [farmerBatch, []]; // second run's claim returns empty
        const first = await GET(authedReq());
        const second = await GET(authedReq());

        expect(first.status).toBe(200);
        expect(second.status).toBe(200);
        expect(mockedSend).toHaveBeenCalledTimes(1); // T2: exactly one send
        expect((await second.json()).status).toBe('idle');
    });

    it('dormant gate — WhatsApp envs unset → no claims, no attempts burned, no sends', async () => {
        delete process.env.WHATSAPP_CLOUD_TOKEN;
        delete process.env.WHATSAPP_PHONE_NUMBER_ID;
        claimQueue = [farmerBatch]; // would claim if it tried

        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();

        expect(body.status).toBe('dormant');
        expect(claimBodies.length).toBe(0); // nothing claimed
        expect(mockedSend).not.toHaveBeenCalled();
        // Monitoring still records the run (health check sees a live cron)
        expect(cronRunInserts[0].cron_name).toBe('payout-digest');
        // The lock was still requested with the pinned key/TTL
        expect(mockLockCalls).toContainEqual(['cron:payout-digest', 300]);
    });

    it('idle — nothing eligible → 200 idle, no sends', async () => {
        claimQueue = [[]];
        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.status).toBe('idle');
        expect(mockedSend).not.toHaveBeenCalled();
        expect(markBodies.length).toBe(0);
    });

    it('per-farmer isolation — one refused send never stops the pass (207 partial)', async () => {
        claimQueue = [[
            farmerBatch[0],
            { farmer_id: 'f-2', phone: '919800000002', total_net_paise: 45000, order_count: 1, covered_payout_ids: ['p-4'] },
        ]];
        mockedSend.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

        const res = await GET(authedReq());
        expect(res.status).toBe(207); // withCronMonitoring partial semantics
        const body = await res.json();

        expect(body.status).toBe('partial');
        expect(body.sent_count).toBe(1);
        expect(body.failed).toEqual([{ farmer_id: 'f-1', error: 'whatsapp_send_refused' }]);
        // The refused farmer's digest is NOT marked sent — retry semantics
        expect(markBodies).toEqual([{ p_farmer_id: 'f-2', p_digest_date: todayUTC() }]);
        expect(mockedSend).toHaveBeenCalledTimes(2);
    });

    it('mark RPC failure — counted as failed, pass continues, 207', async () => {
        claimQueue = [farmerBatch];
        markError = true;

        const res = await GET(authedReq());
        expect(res.status).toBe(207);
        const body = await res.json();
        expect(body.sent_count).toBe(0);
        expect(body.failed[0]).toEqual({ farmer_id: 'f-1', error: expect.stringContaining('mark boom') });
    });

    it('mark returns FALSE (concurrent runner already marked) — idempotent completion, counted sent', async () => {
        claimQueue = [farmerBatch];
        markReturnsFalse = true;

        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();
        // The farmer-day is complete either way; the overlap is the
        // accepted rare duplicate (at-least-once, disclosed in the route).
        expect(body.status).toBe('success');
        expect(body.sent_count).toBe(1);
        expect(body.failed).toEqual([]);
    });

    it('fails LOUD with 500 when the claim RPC drops (Round-10 F1 lesson)', async () => {
        claimError = true;
        const res = await GET(authedReq());
        expect(res.status).toBe(500);
        const body = await res.json();
        expect(body.error).toContain('digest claim RPC failed');
        // withCronMonitoring recorded the failure for the health check
        expect(cronRunUpdates.some((u: any) => u.status === 'failed')).toBe(true);
    });

    it('lock not acquired → benign skip (207), nothing claimed, cron_runs NOT success', async () => {
        lockRefused = true;
        const res = await GET(authedReq());
        // WO-CRON-TRUTH-001: a lock-busy skip is no longer an ordinary
        // 200/success — 207 + body states the skip + cron_runs 'partial'.
        expect(res.status).toBe(207);
        const body = await res.json();
        expect(body.status).toBe('skipped_lock_busy');
        expect(body.skipped).toBe(true);
        expect(claimBodies.length).toBe(0);
        const lastUpd = cronRunUpdates[cronRunUpdates.length - 1];
        expect(lastUpd.status).toBe('partial');
        expect(lastUpd.metadata && lastUpd.metadata.outcome).toBe('skipped_lock_busy');
    });

    it('rejects unauthorized callers (no bearer secret)', async () => {
        const res = await GET(new Request('http://localhost:3000/api/cron/payout-digest'));
        expect(res.status).toBe(401);
        expect(claimBodies.length).toBe(0);
        expect(cronRunInserts.length).toBe(0); // rejected before any DB write
    });
});
