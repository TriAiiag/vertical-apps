/**
 * WO-CRON-TRUTH-001 — caller/monitoring integration matrix (RED-FIRST).
 *
 * Group 8 of the mandatory regression matrix in issue #158 §3: persisted
 * status / structured telemetry and HTTP response semantics for EVERY
 * outcome, for EVERY withCronLock consumer — including the
 * payout-digest/LOCKED path and the withCronMonitoring persistence layer.
 *
 * The withCronLock helper is replaced by a programmable mock that emits the
 * NEW contract outcomes, so each route's mapping can be exercised without
 * running business logic (handlers never run for non-completed outcomes —
 * that itself is asserted by the sentinel identity checks).
 *
 * The Supabase admin client is faked at the boundary to capture the
 * `cron_runs` rows withCronMonitoring persists. Sentry is the repo's
 * moduleNameMapper mock. requireCronSecret is the REAL guard satisfied via
 * CRON_SECRET + Bearer header (S5b precedent).
 *
 * These tests FAIL against the pre-fix routes (which collapse every
 * non-success outcome into a null → 200 success-flavored response).
 */

process.env.CRON_SECRET = 'test-cron-secret';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';

import { NextResponse } from 'next/server';
import { captureException, captureMessage } from '@sentry/nextjs';

// ─── Programmable lock outcome (new contract) ────────────────────────────────

type Programmed =
    | { outcome: 'completed'; value?: unknown }
    | { outcome: 'skipped-lock-busy' }
    | { outcome: 'acquire-failed'; error?: Error }
    | { outcome: 'handler-failed'; error?: Error; releaseError?: Error }
    | { outcome: 'completed-release-uncertain'; value?: unknown; releaseError?: Error };

let mockProgrammed: Programmed = { outcome: 'completed' };
const mockLockCalls: Array<[string, number]> = [];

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
    // The real response-flagging helper (pure, no Redis dependency) and the
    // real durable-alert helper (AG C2) — both exercise their actual paths.
    flagReleaseUncertainResponse:
        jest.requireActual('@/lib/cron/with-cron-lock').flagReleaseUncertainResponse,
    alertReleaseUncertain:
        jest.requireActual('@/lib/cron/with-cron-lock').alertReleaseUncertain,
}));

// ─── Fake Supabase admin capturing cron_runs persistence ─────────────────────

const mockCronRunsOps: Array<{ kind: 'insert' | 'update'; payload: Record<string, any> }> = [];
const mockSupabaseAdmin = {
    from: (table: string) => {
        if (table !== 'cron_runs') {
            // Business handlers never run for non-completed outcomes in this
            // suite; any other table touch means a leak in the mapping.
            throw new Error(`[caller-matrix] unexpected table touch: ${table}`);
        }
        const chain: any = {
            insert: (payload: any) => {
                mockCronRunsOps.push({ kind: 'insert', payload });
                return chain;
            },
            select: () => chain,
            single: async () => ({ data: { id: 'run-1' } }),
            update: (payload: any) => {
                mockCronRunsOps.push({ kind: 'update', payload });
                return chain;
            },
            eq: () => chain,
        };
        return chain;
    },
};
jest.mock('@/lib/supabase', () => ({ getSupabaseServerAdmin: () => mockSupabaseAdmin }));

// Telemetry client neutralized (S5b precedent).
jest.mock('@/lib/posthog-node', () => ({
    default: null,
    captureAIEvent: jest.fn(),
    isFeatureEnabled: jest.fn(async () => false),
}));

// ─── Route imports (after mocks) ──────────────────────────────────────────────

import { GET as ledgerAssert } from '../../app/api/cron/ledger-assert/route';
import { GET as paymentExpiry } from '../../app/api/cron/payment-expiry/route';
import { GET as updatePrices } from '../../app/api/cron/update-prices/route';
import { GET as activatePayoutUpi } from '../../app/api/cron/activate-payout-upi/route';
import { GET as payoutReconciliation } from '../../app/api/cron/payout-reconciliation/route';
import { GET as releaseEscrow } from '../../app/api/cron/release-escrow/route';
import { GET as payout } from '../../app/api/cron/payout/route';
import { GET as processRefunds } from '../../app/api/cron/process-refunds/route';
import { GET as payoutDigest } from '../../app/api/cron/payout-digest/route';
import { GET as dlqMonitor } from '../../app/api/cron/dlq-monitor/route';

type RouteHandler = (req: Request) => Promise<Response>;

const DIRECT_ROUTES: Array<[string, RouteHandler]> = [
    ['ledger-assert', ledgerAssert as RouteHandler],
    ['payment-expiry', paymentExpiry as RouteHandler],
    ['update-prices', updatePrices as RouteHandler],
    ['activate-payout-upi', activatePayoutUpi as RouteHandler],
    ['payout-reconciliation', payoutReconciliation as RouteHandler],
    ['release-escrow', releaseEscrow as RouteHandler],
    ['payout', payout as RouteHandler],
    ['process-refunds', processRefunds as RouteHandler],
];

const MONITORED_ROUTES: Array<[string, RouteHandler]> = [
    ['payout-digest', payoutDigest as RouteHandler],
    ['dlq-monitor', dlqMonitor as RouteHandler],
];

const makeReq = (name: string) =>
    new Request(`http://localhost/api/cron/${name}`, {
        headers: { authorization: 'Bearer test-cron-secret' },
    });

/** A fresh completed-business-response sentinel (identity must be preserved). */
const makeSentinel = () =>
    new NextResponse(JSON.stringify({ sentinel: true, business: 'ran' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
    });

const lastUpdate = () => {
    const ups = mockCronRunsOps.filter((o) => o.kind === 'update');
    return ups[ups.length - 1].payload;
};

beforeEach(() => {
    mockCronRunsOps.length = 0;
    mockLockCalls.length = 0;
    (captureException as jest.Mock).mockClear();
    (captureMessage as jest.Mock).mockClear();
});

// ─── Direct routes (no withCronMonitoring) ────────────────────────────────────

describe.each(DIRECT_ROUTES)('caller matrix — /api/cron/%s (direct)', (name, GET) => {
    it('skipped-lock-busy → HTTP 200 (scheduler compat) with a NON-success body (WO §3 / AG G-1)', async () => {
        mockProgrammed = { outcome: 'skipped-lock-busy' };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(200);
        const body = await res.json();
        // AG review G-1 fix: a lock-busy skip must NOT emit success:true —
        // external callers inspecting body.success must not record a
        // completed run for a job that performed no business work.
        expect(body.success).toBe(false);
        expect(body.skipped).toBe(true);
        expect(body.status).toBe('LOCKED');
        expect(String(body.message)).toMatch(/skip|concurrent|active/i);
    });

    it('acquire-failed → HTTP 503 infrastructure failure, never a benign skip', async () => {
        mockProgrammed = {
            outcome: 'acquire-failed',
            error: Object.assign(new Error('Upstash 429'), { status: 429 }),
        };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(503);
        const body = await res.json();
        expect(body.success).toBe(false);
        expect(String(body.error)).toMatch(/lock acquisition/i);
    });

    it('handler-failed → HTTP 500 carrying the ORIGINAL handler error message', async () => {
        mockProgrammed = { outcome: 'handler-failed', error: new Error('escrow RPC timed out') };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(500);
        const body = await res.json();
        expect(body.success).toBe(false);
        expect(String(body.error)).toContain('escrow RPC timed out');
        expect(String(body.error)).not.toMatch(/redis/i);
    });

    it('completed-release-uncertain → business response PRESERVED (identity) + release flag; no replay', async () => {
        const sentinel = makeSentinel();
        mockProgrammed = { outcome: 'completed-release-uncertain', value: sentinel };
        const res = await GET(makeReq(name));

        // The completed business response itself is returned — not rebuilt,
        // not retried, not discarded.
        expect(res).toBe(sentinel);
        expect(res.status).toBe(200);
        expect(res.headers.get('X-Cron-Lock-Release')).toBe('uncertain');
        // AG review C2 fix: direct-route release uncertainty is durably
        // alerted (warning-level Sentry capture, parity with the monitored
        // wrapper) — stdout alone is ephemeral and schedulers drop headers.
        expect(captureMessage).toHaveBeenCalledWith(
            expect.stringMatching(/release uncertain/i),
            expect.objectContaining({ level: 'warning' })
        );
    });

    it('completed → handler response returned unchanged (identity)', async () => {
        const sentinel = makeSentinel();
        mockProgrammed = { outcome: 'completed', value: sentinel };
        const res = await GET(makeReq(name));

        expect(res).toBe(sentinel);
        expect(res.headers.get('X-Cron-Lock-Release')).toBeNull();
    });
});

// ─── Monitored routes (withCronMonitoring + cron_runs persistence) ───────────

describe.each(MONITORED_ROUTES)('caller matrix — /api/cron/%s (monitored)', (name, GET) => {
    it('skipped-lock-busy (the old LOCKED/locked path) → 207 + cron_runs partial + outcome metadata, NOT success', async () => {
        mockProgrammed = { outcome: 'skipped-lock-busy' };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(207);
        const body = await res.json();
        expect(body.success).toBe(false);
        expect(body.skipped).toBe(true);
        expect(body.status).toBe('skipped_lock_busy');

        const upd = lastUpdate();
        expect(upd.status).not.toBe('success');
        expect(upd.status).toBe('partial');
        expect(upd.metadata).toEqual({ outcome: 'skipped_lock_busy' });
        expect(String(upd.error_message)).toMatch(/skipped.*lock|lock.*skip|concurrent/i);
        // Benign skip: no error-level Sentry noise.
        expect(captureException).not.toHaveBeenCalled();
    });

    it('acquire-failed → 500 + cron_runs failed + Sentry capture', async () => {
        mockProgrammed = {
            outcome: 'acquire-failed',
            error: Object.assign(new Error('Upstash 429'), { status: 429 }),
        };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(500);
        const body = await res.json();
        expect(body.success).toBe(false);
        expect(String(body.error)).toMatch(/lock acquisition/i);

        const upd = lastUpdate();
        expect(upd.status).toBe('failed');
        expect(String(upd.error_message)).toMatch(/lock acquisition/i);
        expect(captureException).toHaveBeenCalled();
    });

    it('handler-failed → 500 + cron_runs failed with the ORIGINAL message (not Redis-labeled)', async () => {
        mockProgrammed = { outcome: 'handler-failed', error: new Error('WhatsApp send blew up') };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(500);
        const upd = lastUpdate();
        expect(upd.status).toBe('failed');
        expect(String(upd.error_message)).toContain('WhatsApp send blew up');
        expect(String(upd.error_message)).not.toMatch(/redis/i);
        expect(captureException).toHaveBeenCalled();
    });

    it('completed-release-uncertain → 200 (no replay invitation) + partial row + warning telemetry', async () => {
        mockProgrammed = {
            outcome: 'completed-release-uncertain',
            value: { success: true, status: 'success', sent_count: 5 },
            releaseError: new Error('redis DEL failed'),
        };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(200);
        // AG review G-4 fix: monitored routes carry the same
        // X-Cron-Lock-Release header the direct routes stamp via
        // flagReleaseUncertainResponse.
        expect(res.headers.get('X-Cron-Lock-Release')).toBe('uncertain');
        const body = await res.json();
        expect(body.success).toBe(true);
        expect(body.status).toBe('completed_release_uncertain');
        expect(String(body.warning)).toMatch(/release/i);

        const upd = lastUpdate();
        expect(upd.status).toBe('partial');
        expect(upd.metadata).toEqual({ outcome: 'completed_release_uncertain' });
        expect(String(upd.error_message)).toMatch(/release/i);
        // "Alert appropriately": warning-level message capture.
        expect(captureMessage).toHaveBeenCalled();
    });

    it('completed-release-uncertain with handler metadata → metadata MERGED with outcome, not clobbered (AG G-3)', async () => {
        mockProgrammed = {
            outcome: 'completed-release-uncertain',
            value: {
                success: true,
                status: 'success',
                sent_count: 5,
                metadata: { batch_id: 'b-102', channel: 'whatsapp' },
            },
            releaseError: new Error('redis DEL failed'),
        };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(200);
        const upd = lastUpdate();
        expect(upd.status).toBe('partial');
        // The handler's own diagnostic fields survive; the outcome is added.
        expect(upd.metadata).toEqual({
            batch_id: 'b-102',
            channel: 'whatsapp',
            outcome: 'completed_release_uncertain',
        });
    });

    it('completed → 200 + cron_runs success (unchanged behavior)', async () => {
        mockProgrammed = { outcome: 'completed', value: { success: true, status: 'success', processed: 0 } };
        const res = await GET(makeReq(name));

        expect(res.status).toBe(200);
        const upd = lastUpdate();
        expect(upd.status).toBe('success');
        expect(captureException).not.toHaveBeenCalled();
    });
});
