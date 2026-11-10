/**
 * WO-CRON-TRUTH-001 — withCronMonitoring persistence-failure injection
 * (RED-FIRST for AG review Finding C4 on PR #159, verified against Chair C4).
 *
 * Failure modes being locked in:
 *  1. Handler FAILED + cron_runs update rejects → the DB error must NOT
 *     escape the catch block. The response is still 500 carrying the
 *     ORIGINAL handler error, and Sentry captures the ORIGINAL error —
 *     pre-fix, the persistence blip bypassed Sentry entirely and replaced
 *     the primary error with an infrastructure error.
 *  2. Handler COMPLETED + cron_runs update rejects → the business success
 *     must NOT be flipped. The response is still 200 with the handler's
 *     result and Sentry does NOT capture anything — pre-fix, the escaping
 *     DB error landed in the catch block, logged status 'failed' and
 *     returned 500, inviting scheduler retries of work that already
 *     happened (duplicate payment/payout risk).
 *
 * The Supabase admin client is faked with a PROGRAMMABLE update() that can
 * be made to reject — the caller-matrix fake always succeeds, which is
 * exactly the gap C4 identified (§4 vector 9).
 */

process.env.CRON_SECRET = 'test-cron-secret';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';

import { captureException } from '@sentry/nextjs';

// ─── Programmable lock outcome (same contract shape as caller-matrix) ─────────

type Programmed =
    | { outcome: 'completed'; value?: unknown }
    | { outcome: 'skipped-lock-busy' }
    | { outcome: 'acquire-failed'; error?: Error }
    | { outcome: 'handler-failed'; error?: Error; releaseError?: Error }
    | { outcome: 'completed-release-uncertain'; value?: unknown; releaseError?: Error };

let mockProgrammed: Programmed = { outcome: 'completed' };

jest.mock('@/lib/cron/with-cron-lock', () => ({
    withCronLock: (_key: string, _ttl: number, _fn: () => Promise<unknown>) => {
        const p = mockProgrammed;
        switch (p.outcome) {
            case 'completed':
                return Promise.resolve({ status: 'completed', value: p.value });
            case 'skipped-lock-busy':
                return Promise.resolve({ status: 'skipped-lock-busy' });
            case 'acquire-failed':
                return Promise.resolve({
                    status: 'acquire-failed',
                    error: p.error ?? new Error('Upstash: rate limit exceeded'),
                });
            case 'handler-failed':
                return Promise.resolve({
                    status: 'handler-failed',
                    error: p.error ?? new Error('handler original failure'),
                    releaseError: p.releaseError,
                });
            case 'completed-release-uncertain':
                return Promise.resolve({
                    status: 'completed-release-uncertain',
                    value: p.value,
                    releaseError: p.releaseError ?? new Error('redis DEL failed'),
                });
        }
    },
    flagReleaseUncertainResponse:
        jest.requireActual('@/lib/cron/with-cron-lock').flagReleaseUncertainResponse,
    alertReleaseUncertain:
        jest.requireActual('@/lib/cron/with-cron-lock').alertReleaseUncertain,
}));

// ─── Fake Supabase with a PROGRAMMABLE failing update() ──────────────────────

let mockUpdateShouldReject = false;
const mockUpdatePayloads: Array<Record<string, any>> = [];

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: () => ({
        from: (table: string) => {
            if (table !== 'cron_runs') {
                throw new Error(`[persistence-injection] unexpected table touch: ${table}`);
            }
            const chain: any = {
                insert: () => chain,
                select: () => chain,
                single: async () => ({ data: { id: 'run-1' } }),
                update: (payload: Record<string, any>) => {
                    mockUpdatePayloads.push(payload);
                    if (mockUpdateShouldReject) {
                        // The .eq('id', runId) call is awaited by the wrapper —
                        // rejection there is what C4 injects.
                        return {
                            eq: () =>
                                Promise.reject(
                                    new Error('supabase: connection terminated unexpectedly')
                                ),
                        };
                    }
                    return { eq: () => Promise.resolve({}) };
                },
                eq: () => chain,
            };
            return chain;
        },
    }),
}));

jest.mock('@/lib/posthog-node', () => ({
    default: null,
    captureAIEvent: jest.fn(),
    isFeatureEnabled: jest.fn(async () => false),
}));

// ─── Monitored route imports (after mocks) ────────────────────────────────────

import { GET as payoutDigest } from '../../app/api/cron/payout-digest/route';
import { GET as dlqMonitor } from '../../app/api/cron/dlq-monitor/route';

type RouteHandler = (req: Request) => Promise<Response>;

const MONITORED_ROUTES: Array<[string, RouteHandler]> = [
    ['payout-digest', payoutDigest as RouteHandler],
    ['dlq-monitor', dlqMonitor as RouteHandler],
];

const makeReq = (name: string) =>
    new Request(`http://localhost/api/cron/${name}`, {
        headers: { authorization: 'Bearer test-cron-secret' },
    });

const PERSIST_FAIL = 'supabase: connection terminated unexpectedly';

beforeEach(() => {
    mockUpdateShouldReject = false;
    mockUpdatePayloads.length = 0;
    (captureException as jest.Mock).mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    (console.error as jest.Mock).mockRestore();
});

describe.each(MONITORED_ROUTES)(
    'withCronMonitoring persistence injection — /api/cron/%s (AG C4)',
    (name, GET) => {
        it('handler FAILED + cron_runs update rejects → 500 with the ORIGINAL handler error; Sentry captures the ORIGINAL error, not the DB blip', async () => {
            mockUpdateShouldReject = true;
            mockProgrammed = {
                outcome: 'handler-failed',
                error: new Error('PaymentGatewayTimeout: upstream 504'),
            };

            const res = await GET(makeReq(name));

            // Pre-fix: the rejection escaped the catch block and the promise
            // itself rejected before any response existed.
            expect(res.status).toBe(500);
            const body = await res.json();
            expect(body.success).toBe(false);
            expect(String(body.error)).toContain('PaymentGatewayTimeout');
            expect(String(body.error)).not.toMatch(new RegExp(PERSIST_FAIL, 'i'));

            // The PRIMARY failure reaches Sentry — not the persistence error.
            expect(captureException).toHaveBeenCalledTimes(1);
            const captured = (captureException as jest.Mock).mock.calls[0][0] as Error;
            expect(String(captured?.message ?? captured)).toContain('PaymentGatewayTimeout');
        });

        it('handler COMPLETED + cron_runs update rejects → business success NOT flipped: still 200, no false 500, no Sentry error capture', async () => {
            mockUpdateShouldReject = true;
            mockProgrammed = {
                outcome: 'completed',
                value: { success: true, status: 'success', processed: 3 },
            };

            const res = await GET(makeReq(name));

            // Pre-fix: the escaping DB error landed in the catch block →
            // 500 + 'failed' row → scheduler retries completed work.
            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body.success).toBe(true);
            expect(body.processed).toBe(3);
            expect(captureException).not.toHaveBeenCalled();

            // The persistence failure is logged as SECONDARY evidence.
            expect(console.error).toHaveBeenCalledWith(
                expect.stringContaining('Failed to persist cron_runs completion'),
                expect.any(Error)
            );
        });

        it('handler COMPLETED + update rejects → the wrapper still attempted the truthful update payload before failing', async () => {
            mockUpdateShouldReject = true;
            mockProgrammed = {
                outcome: 'completed',
                value: { success: true, status: 'success', processed: 3 },
            };

            await GET(makeReq(name));

            expect(mockUpdatePayloads.length).toBeGreaterThan(0);
            expect(mockUpdatePayloads[0].status).toBe('success');
        });
    }
);
