/**
 * WO-CRON-TRUTH-001 — checkCronHealth business-work staleness (RED-FIRST for
 * AG review Finding G-2 on PR #159).
 *
 * Falsification being locked in: with the pre-fix checkCronHealth, a cron
 * that is chronically lock-busy NEVER alerts. Every scheduled invocation —
 * including skips — inserts a fresh cron_runs row with started_at = NOW()
 * (status 'partial' via the WO outcome semantics), so "hours since last run"
 * measured from the newest row of ANY status is always ~0 and the
 * `hoursSinceRun > maxIntervalHours * 2` STALE branch can never fire. A
 * payout-digest pipeline stalled for two weeks reported 100% healthy.
 *
 * The fix adds an orthogonal check: staleness of the last run that actually
 * COMPLETED business work (status = 'success'). Legacy alerts (NEVER RUN,
 * LAST RUN FAILED, STUCK IN 'running', row-recency STALE) are preserved.
 *
 * The Supabase admin client is faked at the boundary; Sentry is the repo's
 * moduleNameMapper mock. requireCronSecret is not involved — the health
 * route guards itself; the library function is exercised directly.
 */

import { checkCronHealth } from '../../lib/cron-monitoring';

// ─── Programmable cron_runs fake ─────────────────────────────────────────────

type Row = { status?: string; started_at: string; completed_at?: string };

let mockLastRun: (cronName: string) => Row | null = () => null;
let mockLastSuccess: (cronName: string) => Row | null = () => null;

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: () => ({
        from: (table: string) => {
            if (table !== 'cron_runs') {
                throw new Error(`[health-staleness] unexpected table touch: ${table}`);
            }
            const state: { cronName: string | null } = { cronName: null };
            const chain: any = {
                select: () => chain,
                eq: (k: string, v: unknown) => {
                    if (k === 'cron_name') state.cronName = v as string;
                    return chain;
                },
                order: () => chain,
                limit: () => chain,
                // Query A — newest row of ANY status (legacy check).
                single: async () => ({ data: mockLastRun(state.cronName ?? '') }),
                // Query B — newest row with status = 'success' (G-2 fix).
                maybeSingle: async () => ({ data: mockLastSuccess(state.cronName ?? '') }),
            };
            return chain;
        },
    }),
}));

/** Apply one scenario to every monitored cron (checkCronHealth iterates a fixed table). */
const setScenario = (lastRun: Row | null, lastSuccess: Row | null) => {
    mockLastRun = () => lastRun;
    mockLastSuccess = () => lastSuccess;
};

const hAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

beforeEach(() => {
    setScenario(null, null);
});

// ─── The falsification itself ─────────────────────────────────────────────────

describe('checkCronHealth — business-work staleness (AG review G-2 on PR #159)', () => {
    it('CHRONIC LOCK-BUSY SKIP LOOP → alerts STALE BUSINESS WORK even though the newest partial row is fresh', async () => {
        // Every invocation of the last 3 days skipped (partial rows keep
        // being written with started_at = NOW()); last genuine business
        // success was 72h ago. Pre-fix: ZERO alerts (the falsified claim).
        setScenario({ status: 'partial', started_at: hAgo(0.3) }, { started_at: hAgo(72) });

        const res = await checkCronHealth();

        expect(res.success).toBe(false);
        expect(res.alerts.length).toBeGreaterThan(0);
        for (const alert of res.alerts) {
            expect(alert).toMatch(/STALE BUSINESS WORK/);
        }
    });

    it('CHRONIC SKIP FROM DAY ONE (never a successful run) → alerts NO SUCCESSFUL RUN EVER', async () => {
        setScenario({ status: 'partial', started_at: hAgo(0.2) }, null);

        const res = await checkCronHealth();

        expect(res.success).toBe(false);
        expect(res.alerts.length).toBeGreaterThan(0);
        for (const alert of res.alerts) {
            expect(alert).toMatch(/NO SUCCESSFUL RUN EVER/);
        }
    });

    it('HEALTHY system (recent success) → no alerts, no false positives from the new check', async () => {
        setScenario({ status: 'success', started_at: hAgo(0.5) }, { started_at: hAgo(0.5) });

        const res = await checkCronHealth();

        expect(res.success).toBe(true);
        expect(res.alerts).toEqual([]);
    });

    it('LEGACY SEMANTICS PRESERVED — last run failed → LAST RUN FAILED still fires', async () => {
        setScenario({ status: 'failed', started_at: hAgo(1) }, { started_at: hAgo(1) });

        const res = await checkCronHealth();

        expect(res.success).toBe(false);
        expect(res.alerts.length).toBeGreaterThan(0);
        for (const alert of res.alerts) {
            expect(alert).toMatch(/LAST RUN FAILED/);
        }
    });

    it('SCHEDULER STOPPED ENTIRELY (old rows of any kind) → both the legacy row-recency STALE and the new STALE BUSINESS WORK fire', async () => {
        setScenario({ status: 'success', started_at: hAgo(100) }, { started_at: hAgo(100) });

        const res = await checkCronHealth();

        expect(res.success).toBe(false);
        expect(res.alerts.some((a) => a.includes('STALE — last ran'))).toBe(true);
        expect(res.alerts.some((a) => a.includes('STALE BUSINESS WORK'))).toBe(true);
    });
});
