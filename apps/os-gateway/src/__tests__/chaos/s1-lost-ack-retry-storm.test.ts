/**
 * S1 — Lost-ack retry storm (webhook duplicate delivery).
 *
 * Two protections, two levels:
 *   S1a (route level, PIN): a lost-ack storm — Razorpay re-delivers the same
 *   signed event 10× concurrently — processes EXACTLY ONE. The webhook_events
 *   unique-constraint + maybeSingle pre-check dedupe is real but was never
 *   pinned by a test (CH-3 on #34). This spec pins it.
 *   S1b (policy level, TRIPWIRE): the same storm while Supabase is degraded
 *   (500 + 3s latency). With the breaker enforcing, the storm is absorbed in
 *   bounded time and subsequent RPC attempts fail fast; on report-only
 *   (pristine-equivalent, CHAOS_RECEIPT=report-only) every attempt eats the
 *   full degradation and the timing assertion fails — by design.
 */

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import crypto from 'crypto';
import { hang, settleHangTimers } from './hang-timers';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';

import { POST as webhookPost } from '../../app/api/orders/webhook/route';
import { rpcWithPolicy, resetMoneyRoutePolicies } from '../../lib/resilience/policies';
import { getSupabaseServerAdmin } from '../../lib/supabase';

const RECEIPT = process.env.CHAOS_RECEIPT === 'report-only';
const WEBHOOK_SECRET = 'whsec_test_s1';

const SUPABASE = 'https://mocked-project.supabase.co';

// ─── S1a: exactly-once under a concurrent duplicate storm ────────────────────

let webhookInserts = 0;

const server = setupServer(
    // maybeSingle pre-check: no prior event found (all 10 racers see "not seen")
    http.get(`${SUPABASE}/rest/v1/webhook_events`, () => HttpResponse.json([])),
    // Unique-constraint claim: FIRST insert wins; racers get 23505
    http.post(`${SUPABASE}/rest/v1/webhook_events`, () => {
        webhookInserts += 1;
        if (webhookInserts === 1) {
            return HttpResponse.json([{}], { status: 201 });
        }
        return HttpResponse.json({ code: '23505', message: 'duplicate key value violates unique constraint "webhook_events_event_id_key"' }, { status: 400 });
    }),
    // Degraded Supabase for S1b: RPC fails slowly
    // (#60 review fix 2: hang() — discardable timer, same fault semantics)
    http.post(`${SUPABASE}/rest/v1/rpc/release_inventory`, async () => {
        await hang(3000);
        return HttpResponse.json({ message: 'connection unavailable' }, { status: 500 });
    })
);

beforeAll(() => {
    process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
    server.listen({ onUnhandledRequest: 'bypass' });
});
afterEach(() => {
    settleHangTimers(); // #60 review fix 2 — early-settle policy-cut hangs (timers stop, requests complete, sockets drain)
    server.resetHandlers();
    webhookInserts = 0;
});
afterAll(() => server.close());

function signedUnknownEvent(eventId: string): Request {
    // Unknown event type: exercises idempotency only, no downstream branches.
    // r164-D11: envelopes carry a fresh `created_at` (epoch sec) to satisfy
    // the fail-closed 48h freshness window on the webhook route.
    const body = JSON.stringify({
        event: 'payment.authorization.swept',
        payload: { payment: { entity: { id: 'pay_S1', order_id: 'order_S1' } } },
        id: eventId,
        created_at: Math.floor(Date.now() / 1000),
    });
    const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
    return new Request('http://localhost/api/orders/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature },
        body,
    });
}

describe('S1a — lost-ack retry storm: 10 concurrent re-deliveries process exactly once', () => {
    it(
        'dedupes 9 of 10 concurrent duplicates via webhook_events unique claim',
        async () => {
            const responses = await Promise.all(
                Array.from({ length: 10 }, () => webhookPost(signedUnknownEvent('evt_S1_storm') as any))
            );
            const bodies = await Promise.all(responses.map((r) => r.json()));

            expect(responses.every((r) => r.status === 200)).toBe(true);
            const winners = bodies.filter((b: any) => b.success === true && !b.duplicated);
            const duplicates = bodies.filter((b: any) => b.duplicated === true);
            expect(winners.length).toBe(1);
            expect(duplicates.length).toBe(9);
            expect(webhookInserts).toBe(10); // all racers attempted the claim
        },
        15000
    );

    it('rejects tampered signatures (replay hygiene companion)', async () => {
        const bad = new Request('http://localhost/api/orders/webhook', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'deadbeef' },
            body: JSON.stringify({ event: 'x', payload: {}, id: 'evt_tamper' }),
        });
        const res = await webhookPost(bad as any);
        expect(res.status).toBe(403);
    });
});

// ─── S1b: storm under degradation — fail-fast via the money-route RPC policy ──

describe('S1b — retry storm against degraded Supabase (500 + 3s): breaker absorbs it', () => {
    beforeEach(() => {
        process.env.MONEY_ROUTE_RESILIENCE_MODE = RECEIPT ? 'report-only' : 'enforce';
        process.env.SUPABASE_RPC_BREAKER_TIMEOUT_MS = '300';
        process.env.SUPABASE_RPC_BREAKER_VOLUME_THRESHOLD = '5';
        process.env.SUPABASE_RPC_BREAKER_ERROR_PCT = '50';
        process.env.SUPABASE_RPC_BREAKER_RESET_MS = '60000';
        resetMoneyRoutePolicies();
    }, 20000);

    it(
        'first 5 attempts cut at the 300ms budget, then the circuit opens and the rest fail fast',
        async () => {
            const supabase = getSupabaseServerAdmin();
            const results: { error?: { circuitOpen?: boolean } | null }[] = [];

            const t0 = Date.now();
            for (let i = 0; i < 12; i++) {
                results.push(
                    await rpcWithPolicy('release_inventory', () =>
                        supabase.rpc('release_inventory', { p_product_id: 'p1', p_quantity: 1 })
                    )
                );
            }
            const elapsed = Date.now() - t0;

            // Trips after the volume threshold: calls 1–4 eat the 300ms budget;
            // call 5's own failure flips the circuit (state at result-time),
            // calls 6–12 fail fast without any HTTP attempt.
            expect(results.slice(0, 4).every((r) => r.error && !r.error!.circuitOpen)).toBe(true);
            expect(results.filter((r) => r.error?.circuitOpen === true).length).toBe(8);

            // 5 × ~300ms + 7 × ~0ms ≈ 1.6s. On report-only this run takes ≥ 36s
            // and the assertion below fails — the fail-on-pristine receipt.
            expect(elapsed).toBeLessThan(3000);
        },
        30000
    );
});
