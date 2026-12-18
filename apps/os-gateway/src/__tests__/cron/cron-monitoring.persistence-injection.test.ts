/**
 * WO-CRON-TRUTH-001 — withCronMonitoring persistence-failure injection
 * (RED-FIRST for AG review Finding C4 on PR #159, verified against Chair C4;
 * extended RED-FIRST for Chair correction R327.4).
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
 *  3. (Chair R327.4) supabase-js resolves ORDINARY PostgREST database
 *     errors as { data: null, error } — it does not reject. The start-row
 *     insert and both update paths must inspect that returned error and
 *     emit secondary diagnostics, or a permission/constraint/query
 *     failure is silently discarded while the tests stay green.
 *
 * The Supabase admin client is faked with a PROGRAMMABLE update() that can
 * be made to reject — the caller-matrix fake always succeeds, which is
 * exactly the gap C4 identified (§4 vector 9). The fake additionally
 * supports RESOLVED-error results (R327.4) on insert and update, and a
 * rejecting insert (transport fault).
 */

process.env.CRON_SECRET = 'test-cron-secret';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';

import { captureException, captureMessage } from '@sentry/nextjs';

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
let mockUpdateResolvedError: Record<string, unknown> | null = null;
let mockInsertShouldReject = false;
let mockInsertResolvedError: Record<string, unknown> | null = null;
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
                // Chair R327.4: the insert path must handle BOTH failure
                // shapes — a rejected promise (transport fault) and a
                // RESOLVED { data: null, error } (ordinary PostgREST DB
                // error, the documented supabase-js contract).
                single: async () => {
                    if (mockInsertShouldReject) {
                        throw new Error('supabase: insert transport failure (connection reset)');
                    }
                    if (mockInsertResolvedError) {
                        return { data: null, error: mockInsertResolvedError };
                    }
                    return { data: { id: 'run-1' } };
                },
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
                    // Chair R327.4: resolved PostgREST error shape on update.
                    return {
                        eq: () =>
                            Promise.resolve(
                                mockUpdateResolvedError
                                    ? { data: null, error: mockUpdateResolvedError }
                                    : {}
                            ),
                    };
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
    mockUpdateResolvedError = null;
    mockInsertShouldReject = false;
    mockInsertResolvedError = null;
    mockUpdatePayloads.length = 0;
    (captureException as jest.Mock).mockClear();
    (captureMessage as jest.Mock).mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    (console.error as jest.Mock).mockRestore();
    (console.warn as jest.Mock).mockRestore();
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

// ─── Chair correction R327.4: resolved { data, error } contract ───────────────
//
// supabase-js does NOT reject on ordinary PostgREST database errors — it
// resolves { data: null, error }. The rejection tests above cover transport
// faults only; these tests lock in the RESOLVED-error contract on all three
// cron_runs writes (start insert, completion update, failure update).

describe.each(MONITORED_ROUTES)(
    'withCronMonitoring resolved-error injection — /api/cron/%s (Chair R327.4)',
    (name, GET) => {
        // Realistic PostgrestError shape (permission denied on cron_runs).
        const POSTGREST_ERR = {
            message: 'permission denied for table cron_runs',
            code: '42501',
            details: null,
            hint: null,
        };

        it('start insert RESOLVES with a PostgREST error → handler still executes, no update attempted, structured secondary diagnostic emitted', async () => {
            mockInsertResolvedError = { ...POSTGREST_ERR };
            mockProgrammed = {
                outcome: 'completed',
                value: { success: true, status: 'success', processed: 7 },
            };

            const res = await GET(makeReq(name));

            // Business outcome unchanged: completed work stays completed.
            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body.success).toBe(true);
            expect(body.processed).toBe(7);
            expect(captureException).not.toHaveBeenCalled();

            // No runId → no completion/failure update attempted at all.
            expect(mockUpdatePayloads.length).toBe(0);

            // Secondary diagnostics: structured fields (code + message).
            expect(console.warn).toHaveBeenCalledWith(
                expect.stringContaining('cron_runs start-insert'),
                expect.stringContaining('42501')
            );
            expect(console.warn).toHaveBeenCalledWith(
                expect.stringContaining('cron_runs start-insert'),
                expect.stringContaining('permission denied for table cron_runs')
            );
            expect(captureMessage).toHaveBeenCalledWith(
                expect.stringContaining('cron_runs start-insert'),
                expect.objectContaining({ level: 'warning' })
            );
        });

        it('start insert REJECTS (transport fault) → handler still executes — monitoring failure never blocks business work', async () => {
            mockInsertShouldReject = true;
            mockProgrammed = {
                outcome: 'completed',
                value: { success: true, status: 'success', processed: 5 },
            };

            // Pre-fix (R327.4): the un-guarded insert rejection escaped the
            // wrapper entirely — the route promise itself rejected and the
            // handler never ran.
            const res = await GET(makeReq(name));

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body.success).toBe(true);
            expect(body.processed).toBe(5);
            expect(captureException).not.toHaveBeenCalled();
            expect(mockUpdatePayloads.length).toBe(0);
            expect(console.error).toHaveBeenCalledWith(
                expect.stringContaining('Failed to insert cron_runs start row'),
                expect.any(Error)
            );
        });

        it('completion update RESOLVES with a PostgREST error → business success NOT flipped, update attempted, structured secondary diagnostic emitted', async () => {
            mockUpdateResolvedError = { ...POSTGREST_ERR };
            mockProgrammed = {
                outcome: 'completed',
                value: { success: true, status: 'success', processed: 3 },
            };

            const res = await GET(makeReq(name));

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body.success).toBe(true);
            expect(body.processed).toBe(3);
            expect(captureException).not.toHaveBeenCalled();

            // The truthful update was attempted before the error came back.
            expect(mockUpdatePayloads.length).toBeGreaterThan(0);
            expect(mockUpdatePayloads[0].status).toBe('success');

            expect(console.warn).toHaveBeenCalledWith(
                expect.stringContaining('cron_runs completion-update'),
                expect.stringContaining('42501')
            );
            expect(captureMessage).toHaveBeenCalledWith(
                expect.stringContaining('cron_runs completion-update'),
                expect.objectContaining({ level: 'warning' })
            );
        });

        it('failure update RESOLVES with a PostgREST error → 500 with the ORIGINAL handler error, Sentry captures the ORIGINAL error, diagnostic emitted', async () => {
            mockUpdateResolvedError = { ...POSTGREST_ERR };
            mockProgrammed = {
                outcome: 'handler-failed',
                error: new Error('PaymentGatewayTimeout: upstream 504'),
            };

            const res = await GET(makeReq(name));

            expect(res.status).toBe(500);
            const body = await res.json();
            expect(body.success).toBe(false);
            expect(String(body.error)).toContain('PaymentGatewayTimeout');
            expect(String(body.error)).not.toMatch(new RegExp(PERSIST_FAIL, 'i'));

            // The PRIMARY failure reaches Sentry — not the persistence error.
            expect(captureException).toHaveBeenCalledTimes(1);
            const captured = (captureException as jest.Mock).mock.calls[0][0] as Error;
            expect(String(captured?.message ?? captured)).toContain('PaymentGatewayTimeout');

            // The resolved persistence error is secondary evidence.
            expect(console.warn).toHaveBeenCalledWith(
                expect.stringContaining('cron_runs failure-update'),
                expect.stringContaining('42501')
            );
            expect(captureMessage).toHaveBeenCalledWith(
                expect.stringContaining('cron_runs failure-update'),
                expect.objectContaining({ level: 'warning' })
            );
        });

        it('start insert RESOLVES with an error + handler fails → 500 with ORIGINAL error, no update attempted, start-insert diagnostic emitted', async () => {
            mockInsertResolvedError = { ...POSTGREST_ERR };
            mockProgrammed = {
                outcome: 'handler-failed',
                error: new Error('PaymentGatewayTimeout: upstream 504'),
            };

            const res = await GET(makeReq(name));

            expect(res.status).toBe(500);
            const body = await res.json();
            expect(String(body.error)).toContain('PaymentGatewayTimeout');
            expect(captureException).toHaveBeenCalledTimes(1);
            const captured = (captureException as jest.Mock).mock.calls[0][0] as Error;
            expect(String(captured?.message ?? captured)).toContain('PaymentGatewayTimeout');

            // No runId → neither update path was attempted.
            expect(mockUpdatePayloads.length).toBe(0);

            expect(console.warn).toHaveBeenCalledWith(
                expect.stringContaining('cron_runs start-insert'),
                expect.stringContaining('42501')
            );
        });
    }
);
