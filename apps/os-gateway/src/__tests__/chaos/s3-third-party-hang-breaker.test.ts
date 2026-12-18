/**
 * S3 — Third-party hang vs serverless timeout (the #34 flagship tripwire).
 *
 * Validated behavior (skeptic Round-2 architectural veto, human-owner-backed):
 *   inject a 15s hang on the Razorpay path → breaker trips OPEN → subsequent
 *   calls fail-fast (<50ms) → the transaction is routed to the DLQ-equivalent
 *   (escrow_ledger status=FAILED + retry_count + error_log) → after the
 *   resetTimeout a half-open probe succeeds → breaker CLOSED → traffic resumes.
 *
 * Dual-mode receipt discipline: this suite runs in ENFORCE mode by default.
 * Running with CHAOS_RECEIPT=report-only flips the pristine-equivalent
 * variants on — they FAIL BY DESIGN (no trip, full 15s hangs eaten), which is
 * the fail-on-pristine receipt required by the PR template.
 */

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { hang, settleHangTimers } from './hang-timers';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';
process.env.RAZORPAY_KEY_ID = 'rzp_test_mock';
process.env.RAZORPAY_KEY_SECRET = 'mock_secret';
process.env.CRON_SECRET = 'test-cron-secret';

// The cron lock is S2/S5's subject — passthrough here so S3 targets the
// Razorpay hang in isolation.
jest.mock('@/lib/cron/with-cron-lock', () => ({
    withCronLock: (_key: string, _ttl: number, fn: () => Promise<unknown>) =>
        fn().then((value) => ({ status: 'completed', value })),
}));

import { GET as processRefunds } from '../../app/api/cron/process-refunds/route';
import { razorpayPolicy, resetMoneyRoutePolicies } from '../../lib/resilience/policies';

const RECEIPT = process.env.CHAOS_RECEIPT === 'report-only';

// ─── S3a: breaker lifecycle (policy level) ───────────────────────────────────

describe('S3a — Circuit Breaker lifecycle: hang → trip → fail-fast → half-open → recover', () => {
    beforeEach(() => {
        process.env.MONEY_ROUTE_RESILIENCE_MODE = RECEIPT ? 'report-only' : 'enforce';
        process.env.RAZORPAY_BREAKER_TIMEOUT_MS = '250';
        process.env.RAZORPAY_BREAKER_VOLUME_THRESHOLD = '3';
        process.env.RAZORPAY_BREAKER_ERROR_PCT = '50';
        process.env.RAZORPAY_BREAKER_RESET_MS = '250';
        resetMoneyRoutePolicies();
    }, 20000);

    it(
        'trips OPEN after threshold hangs, fails fast without invoking the action, recovers via half-open probe',
        async () => {
            const slowFn = jest.fn(
                () => hang(15000).then(() => 'too-late')
            );

            // Three hangs (each cut at the 250ms policy timeout, not 15s)
            for (let i = 0; i < 3; i++) {
                const t0 = Date.now();
                await expect(razorpayPolicy.fire(slowFn)).rejects.toThrow();
                expect(Date.now() - t0).toBeLessThan(800);
            }
            expect(razorpayPolicy.isOpen()).toBe(true);
            expect(slowFn).toHaveBeenCalledTimes(3);

            // OPEN: fail-fast, action NOT invoked
            const callsBefore = slowFn.mock.calls.length;
            const t1 = Date.now();
            await expect(razorpayPolicy.fire(slowFn)).rejects.toThrow();
            expect(Date.now() - t1).toBeLessThan(80);
            expect(slowFn.mock.calls.length).toBe(callsBefore);

            // Half-open: after resetTimeout a probe gets through and closes
            await new Promise((r) => setTimeout(r, 320));
            const fastFn = jest.fn(() => Promise.resolve('recovered'));
            await expect(razorpayPolicy.fire(fastFn)).resolves.toBe('recovered');
            expect(razorpayPolicy.isOpen()).toBe(false);
        },
        20000
    );

    it(
        'RECEIPT report-only (pristine-equivalent): no trip — every hang eats the full 15s (fails by design)',
        async () => {
            if (!RECEIPT) return; // skipped unless CHAOS_RECEIPT=report-only
            const slowFn = jest.fn(
                () => hang(3000).then(() => 'late')
            );
            for (let i = 0; i < 4; i++) {
                await razorpayPolicy.fire(slowFn);
            }
            // Pristine behavior: circuit NEVER opens, every call completes late.
            expect(razorpayPolicy.isOpen()).toBe(false);
            // The tripwire assertion — fails on pristine-equivalent by design:
            const t0 = Date.now();
            await razorpayPolicy.fire(slowFn);
            expect(Date.now() - t0).toBeLessThan(1000); // FAILS: ~3000ms on report-only
        },
        30000
    );
});

// ─── S3b: route level — hang → FAILED (DLQ-equivalent) ───────────────────────

const escrowPatches: any[] = [];

const server = setupServer(
    // claim_pending_refund returns a job on its 3rd retry (next failure → FAILED)
    http.post('https://mocked-project.supabase.co/rest/v1/rpc/claim_pending_refund', () =>
        HttpResponse.json({
            id: 'escrow-job-1',
            order_id: 'order_1',
            amount: 100,
            retry_count: 2,
            metadata: { razorpay_refund_id: 'pay_HANG', razorpay_order_id: 'order_1' },
        })
    ),
    // Capture the FAILED transition (msw v2: request body is a stream — parse it)
    http.patch('https://mocked-project.supabase.co/rest/v1/escrow_ledger', ({ request: req }) =>
        req.json().then((body: any) => {
            escrowPatches.push(body);
            return new HttpResponse(null, { status: 204 });
        })
    ),
    // 🔥 CHAOS: Razorpay hangs for 15s on both the dedupe pre-check and the refund
    // (#60 review fix 2: hang() = same fault semantics as msw delay(), but the
    // timer is discardable — the policy cuts these at 250ms and the abandoned
    // 15s timers were leaking as Jest open handles.)
    http.get('https://api.razorpay.com/v1/payments/:id/refunds', async () => {
        await hang(15000);
        return new HttpResponse(null, { status: 500 });
    }),
    http.post('https://api.razorpay.com/v1/payments/:id/refund', async () => {
        await hang(15000);
        return new HttpResponse(null, { status: 500 });
    })
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
    settleHangTimers(); // #60 review fix 2 — early-settle policy-cut hangs (timers stop, requests complete, sockets drain)
    server.resetHandlers();
});
afterAll(() => server.close());

describe('S3b — process-refunds under a 15s Razorpay hang (route level)', () => {
    beforeEach(() => {
        process.env.MONEY_ROUTE_RESILIENCE_MODE = RECEIPT ? 'report-only' : 'enforce';
        process.env.RAZORPAY_BREAKER_TIMEOUT_MS = '250';
        process.env.RAZORPAY_BREAKER_VOLUME_THRESHOLD = '3';
        process.env.RAZORPAY_BREAKER_ERROR_PCT = '50';
        process.env.RAZORPAY_BREAKER_RESET_MS = '250';
        escrowPatches.length = 0;
        resetMoneyRoutePolicies();
    }, 20000);

    it(
        'hang is cut by the policy timeout; the job lands in the DLQ-equivalent (FAILED + retry_count + error_log) within a bounded wall clock',
        async () => {
            const req = new Request('http://localhost/api/cron/process-refunds', {
                headers: { authorization: 'Bearer test-cron-secret' },
            });

            const t0 = Date.now();
            const res = await processRefunds(req as any);
            const elapsed = Date.now() - t0;

            // Route catches internally and reports success of the CYCLE
            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body.success).toBe(true);

            // The money mutation never completed: job routed to FAILED
            expect(escrowPatches.length).toBeGreaterThanOrEqual(1);
            const finalPatch = escrowPatches[escrowPatches.length - 1];
            expect(finalPatch.status).toBe('FAILED');
            expect(finalPatch.retry_count).toBe(3);
            expect(finalPatch.error_log).toBeTruthy();

            // Bounded wall clock: two 250ms policy timeouts + overhead, not 30s of hangs.
            // On report-only (pristine-equivalent) this assertion fails: ~30s.
            expect(elapsed).toBeLessThan(5000);
        },
        30000
    );
});
