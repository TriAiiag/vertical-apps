/**
 * S4 — Slow-network budget (2G-throttled client conditions, phase-1 slice).
 *
 * Phase 2 adds full 2G-throttled mobile E2E via Playwright route throttling;
 * the phase-1 slice proves the SERVER-side half: a checkout order creation
 * against a slow Razorpay (8s response — a bad-network day) is bounded by the
 * per-call policy budget and degrades into the route's existing graceful
 * error, instead of hanging a serverless invocation to the platform ceiling.
 *
 * TRIPWIRE: on report-only (pristine-equivalent, CHAOS_RECEIPT=report-only)
 * the budget assertion fails — the call eats the full 8s delay.
 */

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { hang, settleHangTimers } from './hang-timers';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';
process.env.RAZORPAY_KEY_ID = 'rzp_test_mock';
process.env.RAZORPAY_KEY_SECRET = 'mock_secret';

import { PaymentProvider } from '../../features/checkout/payment-provider';
import { resetMoneyRoutePolicies, razorpayPolicy } from '../../lib/resilience/policies';

const RECEIPT = process.env.CHAOS_RECEIPT === 'report-only';

const server = setupServer(
    // 🔥 CHAOS: Razorpay order creation crawls at 8s (degraded network)
    // (#60 review fix 2: hang() — discardable timer, same fault semantics)
    http.post('https://api.razorpay.com/v1/orders', async () => {
        await hang(8000);
        return HttpResponse.json({ id: 'order_slow', amount: 10000, currency: 'INR' }, { status: 200 });
    }
    )
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
    settleHangTimers(); // #60 review fix 2 — early-settle policy-cut hangs (timers stop, requests complete, sockets drain)
    server.resetHandlers();
});
afterAll(() => server.close());

describe('S4 — checkout order creation under an 8s slow-network hang', () => {
    beforeEach(() => {
        process.env.MONEY_ROUTE_RESILIENCE_MODE = RECEIPT ? 'report-only' : 'enforce';
        process.env.RAZORPAY_BREAKER_TIMEOUT_MS = '400';
        process.env.RAZORPAY_BREAKER_VOLUME_THRESHOLD = '3';
        process.env.RAZORPAY_BREAKER_ERROR_PCT = '50';
        process.env.RAZORPAY_BREAKER_RESET_MS = '60000';
        resetMoneyRoutePolicies();
    }, 20000);

    it(
        'is cut at the 400ms budget and degrades to the route-level graceful error',
        async () => {
            const t0 = Date.now();
            // The route's existing catch converts policy failures into the
            // user-facing graceful message — no platform-level kill involved.
            await expect(PaymentProvider.createOrder(100, 'order_rcpt')).rejects.toThrow(
                'Payment initialization failed.'
            );
            const elapsed = Date.now() - t0;

            expect(elapsed).toBeLessThan(2500); // budget + overhead — NOT 8s
        },
        15000
    );

    it(
        'RECEIPT report-only (pristine-equivalent): the same call eats the full 8s (fails by design)',
        async () => {
            if (!RECEIPT) return; // skipped unless CHAOS_RECEIPT=report-only
            const t0 = Date.now();
            await expect(PaymentProvider.createOrder(100, 'order_rcpt')).rejects.toThrow();
            // Fails on pristine-equivalent: ~8000ms observed.
            expect(Date.now() - t0).toBeLessThan(2500);
        },
        30000
    );
});
