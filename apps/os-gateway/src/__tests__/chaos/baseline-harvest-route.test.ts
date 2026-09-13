/**
 * GAP-5 — the Phase-0 baseline harvest route (skeptic Turn 6 directive).
 *
 * Guards the contract of GET /api/chaos/baseline:
 *   H-1  CRON_SECRET auth: no/wrong bearer → 401; unset secret → 503
 *        (requireCronSecret semantics — timing-safe compare, audit-logged).
 *   H-2  Happy path: recorded samples render as structured rows AND the
 *        markdown table, with the per-warm-instance scope disclosure
 *        (scope, instance_uptime_s, buffer fill / capacity).
 *   H-3  Non-destructive: harvesting does NOT clear the ring buffer —
 *        consecutive GETs observe the same sample count.
 *   H-4  Empty state: zero samples → honest "no samples" markdown and an
 *        empty baselines array (not a zeroed-out fake table).
 *
 * Percentile assertions pin the recorder's own math (ceil-index selection)
 * on a crafted distribution — the same math the M-4 calibration artifact
 * (breaker-thresholds.md) was built with.
 */

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';
process.env.CRON_SECRET = 'test-cron-secret';

import { GET as harvestBaseline } from '../../app/api/chaos/baseline/route';
import {
    recordPolicySample,
    resetRecorder,
    sampleCount,
    MAX_SAMPLES,
} from '../../lib/resilience/report-only';

function authed(extra?: Record<string, string>): Request {
    return new Request('http://localhost/api/chaos/baseline', {
        headers: { authorization: 'Bearer test-cron-secret', ...extra },
    });
}

describe('H-1 — CRON_SECRET auth (requireCronSecret chain)', () => {
    const SAVED: Record<string, string | undefined> = {};

    beforeAll(() => {
        SAVED.CRON_SECRET = process.env.CRON_SECRET;
    });

    afterAll(() => {
        if (SAVED.CRON_SECRET === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = SAVED.CRON_SECRET;
    });

    it('no authorization header → 401, success:false', async () => {
        const req = new Request('http://localhost/api/chaos/baseline');
        const res = await harvestBaseline(req as any);
        expect(res.status).toBe(401);
        const body = await res.json();
        expect(body.success).toBe(false);
    });

    it('wrong bearer → 401, success:false', async () => {
        const req = new Request('http://localhost/api/chaos/baseline', {
            headers: { authorization: 'Bearer wrong-secret' },
        });
        const res = await harvestBaseline(req as any);
        expect(res.status).toBe(401);
        const body = await res.json();
        expect(body.success).toBe(false);
    });

    it('CRON_SECRET unset → 503 Server misconfigured (fail closed, not open)', async () => {
        delete process.env.CRON_SECRET;
        const req = new Request('http://localhost/api/chaos/baseline');
        const res = await harvestBaseline(req as any);
        expect(res.status).toBe(503);
        const body = await res.json();
        expect(body.success).toBe(false);
    });
});

describe('H-2 — happy path: structured rows + markdown + scope disclosure', () => {
    beforeEach(() => {
        resetRecorder();
        // Crafted distribution: 20 calls, 100..119 ms, 4 failures
        // (ok=false exactly for i in {0,5,10,15}).
        for (let i = 0; i < 20; i++) {
            recordPolicySample('gap5-probe-policy', i % 5 !== 0, 100 + i);
        }
    });

    afterEach(() => {
        resetRecorder();
    });

    it('renders the recorded policy with the recorder\'s own percentile math', async () => {
        const res = await harvestBaseline(authed() as any);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.success).toBe(true);

        const row = body.baselines.find((r: { name: string }) => r.name === 'gap5-probe-policy');
        expect(row).toBeDefined();
        expect(row.count).toBe(20);
        expect(row.failures).toBe(4);
        expect(row.errorRatePct).toBe(20);
        // ceil-index percentile selection on sorted [100..119]:
        expect(row.p50).toBe(109);
        expect(row.p95).toBe(118);
        expect(row.p99).toBe(119);
    });

    it('markdown render carries the Phase-0 table with the policy row', async () => {
        const res = await harvestBaseline(authed() as any);
        const body = await res.json();
        expect(body.markdown).toContain('| policy | calls | failures | error% | p50 (ms) | p95 (ms) | p99 (ms) |');
        expect(body.markdown).toContain('| gap5-probe-policy | 20 | 4 | 20 | 109 | 118 | 119 |');
    });

    it('scope disclosure: per-warm-instance, uptime, buffer fill vs capacity', async () => {
        const res = await harvestBaseline(authed() as any);
        const body = await res.json();
        expect(body.scope).toBe('per-warm-instance');
        expect(typeof body.instance_uptime_s).toBe('number');
        expect(body.samples).toBe(sampleCount());
        expect(body.samples).toBe(20);
        expect(body.capacity).toBe(MAX_SAMPLES);
        expect(body.generated_at).toBeTruthy();
    });
});

describe('H-3 — non-destructive harvest (GET never clears the buffer)', () => {
    beforeEach(() => {
        resetRecorder();
        for (let i = 0; i < 7; i++) {
            recordPolicySample('persist-policy', true, 50 + i);
        }
    });

    afterEach(() => {
        resetRecorder();
    });

    it('consecutive GETs observe the same samples — no harvest-then-clear', async () => {
        const first = await (await harvestBaseline(authed() as any)).json();
        const second = await (await harvestBaseline(authed() as any)).json();
        expect(first.samples).toBe(7);
        expect(second.samples).toBe(7);
        expect(sampleCount()).toBe(7);
    });
});

describe('H-4 — empty state honesty', () => {
    beforeEach(() => {
        resetRecorder();
    });

    it('zero samples → empty baselines array, honest markdown, zero fill', async () => {
        const res = await harvestBaseline(authed() as any);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.success).toBe(true);
        expect(body.baselines).toEqual([]);
        expect(body.samples).toBe(0);
        expect(body.markdown).toBe('Phase-0 baseline: no samples recorded yet.');
    });
});
