/**
 * Escrow release scanner — route orchestration pins (issue #32 D-1/D-2).
 *
 * ROUTE-level tests: MSW stands in for the Supabase REST/RPC transport with
 * the REAL supabase-js client (same pattern as async-payout-route.test.ts
 * from PR #37), so the exact RPC names and payloads are pinned end-to-end.
 * DB-level semantics (release atomicity, D-2 gate arithmetic, 48h window,
 * partial-unique backstops) live in the live-DB verification run and the
 * behavioral tripwires — they need a real Postgres.
 *
 * Tripwire map:
 *   1. Scan passthrough     → find_releaseable_orders p_limit pin
 *   2. D-2 threshold        → p_threshold pin (default + env override)
 *   3. Fail-loud scan       → 500 when the scan RPC drops (Round-10 F1)
 *   4. Refusal semantics    → released:false not counted, pass continues
 *   5. Per-order isolation  → RPC error -> 'partial' + failed[]
 *   6. F-1 housekeeping     → mark_holds_of_refunded_orders called each pass
 */

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';
process.env.CRON_SECRET = 'test-cron-secret';

// Capture the lock key/TTL the route requests (C-3 lesson visibility).
const mockLockCalls: Array<[string, number]> = [];
jest.mock('@/lib/cron/with-cron-lock', () => ({
    withCronLock: (key: string, ttl: number, fn: () => Promise<unknown>) => {
        mockLockCalls.push([key, ttl]);
        return fn().then((value) => ({ status: 'completed', value }));
    },
}));

// M-5 (issue #51): the route now also notifies farmers via
// NotificationSender after each committed release. Delivery semantics are
// pinned by the sender's own suite (m5-notification-sender.test.ts +
// a1-notification-sender.test.ts); this suite keeps its ROUTE-orchestration
// scope, so the sender is a no-op mock (otherwise the farmers lookup would
// hit MSW's unhandled-request bypass and hang against a nonexistent host).
jest.mock('@/lib/services/notification-sender', () => ({
    NotificationSender: {
        escrowReleased: jest.fn().mockResolvedValue(undefined),
        orderConfirmed: jest.fn().mockResolvedValue(undefined),
        sendPushToUser: jest.fn().mockResolvedValue(undefined),
        sendEscrowReleaseDigest: jest.fn().mockResolvedValue(true),
    },
}));

import { NotificationSender } from '@/lib/services/notification-sender';

let GET: (req: any) => Promise<Response>;

const scanBodies: any[] = [];
const releaseBodies: any[] = [];
const housekeepingCalls: number[] = [];

let scanResponse: any = ['11111111-1111-1111-1111-111111111111'];
let scanError: boolean = false;
let releaseResponses: Record<string, any> = {
    '11111111-1111-1111-1111-111111111111': {
        order_id: '11111111-1111-1111-1111-111111111111',
        released: true,
        replayed: false,
        farmers: [{ farmer_id: 'farmer-1', amount: 6700, status: 'HELD_FOR_REVIEW' }],
    },
};
let releaseErrorIds: Set<string> = new Set();
let housekeepingError: boolean = false;

const server = setupServer(
    http.post('https://mocked-project.supabase.co/rest/v1/rpc/find_releaseable_orders', ({ request: req }) => {
        return req.json().then((body: any) => {
            scanBodies.push(body);
            if (scanError) return HttpResponse.json({ message: 'scan dropped' }, { status: 500 });
            return HttpResponse.json(scanResponse);
        });
    }),
    http.post('https://mocked-project.supabase.co/rest/v1/rpc/release_escrow_for_order', ({ request: req }) => {
        return req.json().then((body: any) => {
            releaseBodies.push(body);
            const id = body?.p_order_id;
            if (releaseErrorIds.has(id)) {
                return HttpResponse.json({ message: 'release boom' }, { status: 500 });
            }
            return HttpResponse.json(
                releaseResponses[id] ?? { order_id: id, released: false, reason: 'unknown' }
            );
        });
    }),
    http.post('https://mocked-project.supabase.co/rest/v1/rpc/mark_holds_of_refunded_orders', () => {
        housekeepingCalls.push(housekeepingCalls.length);
        if (housekeepingError) return HttpResponse.json({ message: 'housekeeping boom' }, { status: 500 });
        return HttpResponse.json(2);
    }),
    // #60 review fix 3 (SRE veto): the route-guards audit fetch (POST /api/logs,
    // fire-and-forget) passthrough-'bypass'ed to localhost:3000 in the
    // unauthorized-cron tests — msw v2's passthrough actually connects where
    // v1's never resolved within the suite lifetime, surfacing ECONNREFUSED
    // console noise (including "Cannot log after tests are done" post-teardown
    // flushes, verified on this branch pre-fix). Stub it: the audit trail is
    // not this suite's subject.
    http.post('*/api/logs', () => HttpResponse.json({}))
);

beforeAll(() => {
    delete process.env.PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE;
    jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const route = require('../../app/api/cron/release-escrow/route');
        GET = route.GET;
    });
    server.listen({ onUnhandledRequest: 'bypass' });
});

afterEach(() => {
    server.resetHandlers();
    scanBodies.length = 0;
    releaseBodies.length = 0;
    housekeepingCalls.length = 0;
    scanResponse = ['11111111-1111-1111-1111-111111111111'];
    scanError = false;
    releaseResponses = {
        '11111111-1111-1111-1111-111111111111': {
            order_id: '11111111-1111-1111-1111-111111111111',
            released: true,
            replayed: false,
            farmers: [{ farmer_id: 'farmer-1', amount: 6700, status: 'HELD_FOR_REVIEW' }],
        },
    };
    releaseErrorIds = new Set();
    housekeepingError = false;
    mockLockCalls.length = 0;
    delete process.env.PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE;
});
afterAll(() => server.close());

const authedReq = () => new Request('http://localhost:3000/api/cron/release-escrow', {
    headers: { authorization: 'Bearer test-cron-secret' },
});

describe('GET /api/cron/release-escrow (D-1/D-2 producer)', () => {
    it('passes the scan cap and the DEFAULT D-2 threshold (1e7 paise) to the RPCs', async () => {
        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();

        // Scan payload pin: p_limit = 50
        expect(scanBodies).toEqual([{ p_limit: 50 }]);
        // Release payload pin: threshold passthrough = 10,000,000 paise
        expect(releaseBodies).toEqual([
            { p_order_id: '11111111-1111-1111-1111-111111111111', p_threshold: 10000000 },
        ]);
        expect(body.status).toBe('success');
        expect(body.released_count).toBe(1);
        expect(body.threshold_paise).toBe(10000000);
        // F-1 housekeeping ran
        expect(housekeepingCalls.length).toBe(1);
        expect(body.holds_marked_refunded).toBe(2);
        // #56 (issue audit): the RPC's per-farmer payout STATUS passes
        // through the route untouched — the sender needs it for the
        // status-aware wording (HELD_FOR_REVIEW must never read
        // "released to your account").
        expect(NotificationSender.escrowReleased).toHaveBeenCalledWith({
            farmerEntries: [{ farmer_id: 'farmer-1', amount: 6700, status: 'HELD_FOR_REVIEW' }],
        });
    });

    it('honors PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE env override', async () => {
        process.env.PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE = '5000000';
        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        expect(releaseBodies).toEqual([
            { p_order_id: '11111111-1111-1111-1111-111111111111', p_threshold: 5000000 },
        ]);
        const body = await res.json();
        expect(body.threshold_paise).toBe(5000000);
    });

    it('reports idle when the scan finds nothing', async () => {
        scanResponse = [];
        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.status).toBe('idle');
        expect(body.released_count).toBe(0);
        expect(releaseBodies.length).toBe(0);
    });

    it('fails LOUD with 500 when the scan RPC drops (Round-10 F1 lesson)', async () => {
        scanError = true;
        const res = await GET(authedReq());
        expect(res.status).toBe(500);
        const body = await res.json();
        expect(body.error).toContain('Escrow scan failed');
    });

    it('refusals (released:false) are not counted as releases and do not fail the pass', async () => {
        scanResponse = ['22222222-2222-2222-2222-222222222222'];
        releaseResponses = {
            '22222222-2222-2222-2222-222222222222': {
                order_id: '22222222-2222-2222-2222-222222222222',
                released: false,
                reason: 'active_dispute',
            },
        };
        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.status).toBe('success');
        expect(body.released_count).toBe(0);
        expect(body.failed.length).toBe(0);
    });

    it('isolates per-order release errors: status partial + failed[], pass continues', async () => {
        scanResponse = [
            '11111111-1111-1111-1111-111111111111',
            '33333333-3333-3333-3333-333333333333',
        ];
        releaseErrorIds = new Set(['11111111-1111-1111-1111-111111111111']);
        releaseResponses = {
            '33333333-3333-3333-3333-333333333333': {
                order_id: '33333333-3333-3333-3333-333333333333',
                released: true,
                replayed: true,
                farmers: [],
            },
        };
        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.status).toBe('partial');
        expect(body.released_count).toBe(1);      // 3333 released...
        expect(body.replayed_count).toBe(1);      // ...as a replay
        expect(body.failed).toEqual([
            {
                order_id: '11111111-1111-1111-1111-111111111111',
                error: expect.stringContaining('release boom'),
            },
        ]);
        expect(releaseBodies.length).toBe(2); // both attempted despite the first failing
    });

    it('housekeeping RPC failure does not fail the committed release pass', async () => {
        housekeepingError = true;
        const res = await GET(authedReq());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.status).toBe('success');
        expect(body.released_count).toBe(1);
        expect(body.holds_marked_refunded).toBe(0);
    });

    it('requests the release lock with key cron:release-escrow and a 120s TTL', async () => {
        await GET(authedReq());
        expect(mockLockCalls).toContainEqual(['cron:release-escrow', 120]);
    });

    it('rejects unauthorized callers (no bearer secret)', async () => {
        const res = await GET(new Request('http://localhost:3000/api/cron/release-escrow'));
        expect(res.status).toBe(401);
        expect(scanBodies.length).toBe(0);
    });
});
