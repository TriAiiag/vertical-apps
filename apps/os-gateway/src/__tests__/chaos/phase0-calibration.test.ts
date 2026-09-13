/**
 * Phase-0 calibration tripwire (M-4, 2026-09-12) — keeps docs and code
 * telling the same story after the calibration shipped.
 *
 * Guards:
 *   P0-1  Doc↔code threshold drift: every value in the "Calibrated
 *         thresholds" table of docs/chaos/breaker-thresholds.md must equal
 *         the envInt() fallback in policies.ts (same parsing discipline as
 *         scripts/wrap-coverage-guard.mjs — source of truth is text).
 *   P0-2  Provenance discipline: every calibrated row ships a provenance
 *         column naming DERIVED / RETAINED / CARRIED / MEASURED — the
 *         "thresholds quote their source or they don't ship" rule.
 *   P0-3  Mode flip receipt: with no env set, the default is enforce (the
 *         M-4 flip); MONEY_ROUTE_RESILIENCE_MODE=report-only remains the
 *         documented bypass and demonstrably never trips.
 *   P0-4  Money-RPC existence guard (GAP-6 class, 2026-09-13): every RPC
 *         the money routes call via rpcWithPolicy must be CREATED by some
 *         file in the migration tree — the M-4 calibration run caught
 *         expire_unpaid_orders missing this way; this spec catches it on
 *         every CI run instead of every harness re-run. Also guards the
 *         two-tree mirror discipline (root supabase/migrations must carry
 *         the same files as apps/os-gateway's, identical modulo the 7
 *         historical CRLF/LF line-ending artifacts — a dedicated
 *         formatting-scrub PR is the vehicle for those, NOT this guard,
 *         because dragging those files into a diff pulls ~100 grandfathered
 *         sqlfluff violations into the ratchet's scope).
 *
 * The M-4 calibration itself ran OUTSIDE jest (local PG16 + edge probe —
 * receipts inlined in breaker-thresholds.md); this spec is the permanent
 * guard that the shipped configuration cannot silently drift from the
 * calibrated record.
 */

import fs from 'fs';
import path from 'path';
import { razorpayPolicy, resetMoneyRoutePolicies } from '../../lib/resilience/policies';

const SRC = fs.readFileSync(path.join(__dirname, '../../lib/resilience/policies.ts'), 'utf8');
const DOC = fs.readFileSync(
    path.join(__dirname, '../../../../../docs/chaos/breaker-thresholds.md'),
    'utf8'
);

/** envInt('<NAME>', <fallback>) → fallback, from the policies source. */
function envFallback(envName: string): number | null {
    const m = SRC.match(new RegExp(`envInt\\('${envName}',\\s*(\\d+)\\)`));
    return m ? parseInt(m[1], 10) : null;
}

interface CalibratedRow {
    policy: string;
    timeout: number;
    volumeThreshold: number;
    errorPct: number;
    resetTimeout: number;
    provenance: string;
}

/** Parses the "Calibrated thresholds (replaces the PLACEHOLDER table)" rows. */
function calibratedRows(): CalibratedRow[] {
    const section = DOC.split('## Calibrated thresholds')[1]?.split('##')[0] ?? '';
    const rows: CalibratedRow[] = [];
    for (const line of section.split('\n')) {
        const m = line.match(/^\|\s*`([a-z-]+)`\s*\|\s*([\d\s]+?)\s*ms\s*\|\s*(\d+)\s*\|\s*(\d+)%\s*\|\s*([\d\s]+?)\s*ms\s*\|\s*(.+?)\s*\|/);
        if (!m) continue;
        rows.push({
            policy: m[1],
            timeout: parseInt(m[2].replace(/\s/g, ''), 10),
            volumeThreshold: parseInt(m[3], 10),
            errorPct: parseInt(m[4], 10),
            resetTimeout: parseInt(m[5].replace(/\s/g, ''), 10),
            provenance: m[6].trim(),
        });
    }
    return rows;
}

describe('P0-1 — doc↔code threshold drift guard (M-4 calibrated values)', () => {
    const rows = calibratedRows();

    it('parses both policies from the calibrated table', () => {
        expect(rows.map((r) => r.policy)).toEqual(expect.arrayContaining(['razorpay', 'supabase-rpc-money']));
    });

    it.each(rows.map((r) => [r.policy, r] as const))('%s: doc table equals policies.ts fallbacks', (_name, row) => {
        const prefix = row.policy === 'razorpay' ? 'RAZORPAY' : 'SUPABASE_RPC';
        expect(envFallback(`${prefix}_BREAKER_TIMEOUT_MS`)).toBe(row.timeout);
        expect(envFallback(`${prefix}_BREAKER_VOLUME_THRESHOLD`)).toBe(row.volumeThreshold);
        expect(envFallback(`${prefix}_BREAKER_ERROR_PCT`)).toBe(row.errorPct);
        expect(envFallback(`${prefix}_BREAKER_RESET_MS`)).toBe(row.resetTimeout);
    });
});

describe('P0-2 — provenance discipline (source-or-doesn\'t-ship)', () => {
    const rows = calibratedRows();

    it.each(rows.map((r) => [r.policy, r] as const))('%s: provenance column is present and vocabulary-legal', (_name, row) => {
        expect(row.provenance.length).toBeGreaterThan(0);
        expect(row.provenance).toMatch(/DERIVED|RETAINED|CARRIED|MEASURED/);
    });

    it('the calibration completion stamp exists (M-4, 2026-09-12)', () => {
        expect(DOC).toContain('M-4 Phase-0 calibration: COMPLETE (2026-09-12)');
    });
});

describe('P0-3 — mode default flip receipt (enforce) + report-only bypass', () => {
    const SAVED: Record<string, string | undefined> = {};

    beforeAll(() => {
        for (const k of [
            'MONEY_ROUTE_RESILIENCE_MODE',
            'RAZORPAY_BREAKER_TIMEOUT_MS',
            'RAZORPAY_BREAKER_VOLUME_THRESHOLD',
            'RAZORPAY_BREAKER_ERROR_PCT',
            'RAZORPAY_BREAKER_RESET_MS',
        ]) {
            SAVED[k] = process.env[k];
        }
    });

    beforeEach(() => {
        delete process.env.MONEY_ROUTE_RESILIENCE_MODE;
        resetMoneyRoutePolicies();
    });

    afterAll(() => {
        for (const [k, v] of Object.entries(SAVED)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    });

    it('no env set → default is enforce: threshold failures open the circuit', async () => {
        const boom = () => Promise.reject(new Error('calibration-tripwire-probe'));
        // volumeThreshold 5 + errorPct 50 with 5/5 failures → OPEN
        for (let i = 0; i < 5; i++) {
            await expect(razorpayPolicy.fire(boom)).rejects.toThrow('calibration-tripwire-probe');
        }
        expect(razorpayPolicy.isOpen()).toBe(true);
    }, 20000);

    it('MONEY_ROUTE_RESILIENCE_MODE=report-only → documented bypass, never trips', async () => {
        process.env.MONEY_ROUTE_RESILIENCE_MODE = 'report-only';
        const boom = () => Promise.reject(new Error('calibration-tripwire-probe'));
        for (let i = 0; i < 8; i++) {
            await expect(razorpayPolicy.fire(boom)).rejects.toThrow('calibration-tripwire-probe');
        }
        expect(razorpayPolicy.isOpen()).toBe(false);
    }, 20000);
});

describe('P0-4 — money-RPC migration existence guard (GAP-6 class)', () => {
    // Every RPC the money routes call via rpcWithPolicy (policies.ts header
    // list). A missing CREATE in the migration tree = every fresh environment
    // fails red at runtime — exactly how GAP-6 surfaced in the M-4 run.
    const MONEY_RPCS = [
        'claim_pending_refund',
        'expire_unpaid_orders',
        'cancel_order_and_restore_stock',
        'release_inventory',
    ];

    const APP_MIG_DIR = path.join(__dirname, '../../../supabase/migrations');
    const ROOT_MIG_DIR = path.join(__dirname, '../../../../../supabase/migrations');

    function migrationText(): string {
        return fs
            .readdirSync(APP_MIG_DIR)
            .filter((f) => f.endsWith('.sql'))
            .map((f) => fs.readFileSync(path.join(APP_MIG_DIR, f), 'utf8'))
            .join('\n');
    }

    it.each(MONEY_RPCS.map((n) => [n] as const))(
        '%s: some migration file CREATEs the function',
        (name) => {
            const tree = migrationText();
            const created = new RegExp(
                `CREATE (OR REPLACE )?FUNCTION public\\.${name}\\s*\\(`
            );
            expect(tree).toMatch(created);
        }
    );

    it('the two migration trees stay mirrored (same files, identical modulo historical CRLF/LF artifacts)', () => {
        const appFiles = fs
            .readdirSync(APP_MIG_DIR)
            .filter((f) => f.endsWith('.sql'))
            .sort();
        const rootFiles = fs
            .readdirSync(ROOT_MIG_DIR)
            .filter((f) => f.endsWith('.sql'))
            .sort();
        expect(appFiles).toEqual(rootFiles);
        // LF-normalized comparison: 7 app-tree files carry historical CRLF
        // endings (root is all-LF). Content drift — the GAP-6 class, a
        // function living in one tree only — still fails here; the
        // line-ending artifact is deliberately tolerated (see header).
        const lf = (b: Buffer) => b.toString('utf8').replace(/\r\n/g, '\n');
        for (const f of appFiles) {
            const appContent = lf(fs.readFileSync(path.join(APP_MIG_DIR, f)));
            const rootContent = lf(fs.readFileSync(path.join(ROOT_MIG_DIR, f)));
            expect(appContent).toBe(rootContent);
        }
    });
});

describe('P0-5 — GAP-5 harvest-route existence guard (docs-vs-code drift)', () => {
    // The recorder header and gap-register promised /api/chaos/baseline; it
    // did not exist (GAP-5, the same docs-vs-code class GAP-2 flagged on
    // sw-geo.js). This guard catches the route being silently deleted or
    // disconnected from the recorder on every CI run.
    const ROUTE_FILE = path.join(__dirname, '../../app/api/chaos/baseline/route.ts');
    const REGISTER = fs.readFileSync(
        path.join(__dirname, '../../../../../docs/chaos/gap-register.md'),
        'utf8'
    );

    it('the promised route file exists', () => {
        expect(fs.existsSync(ROUTE_FILE)).toBe(true);
    });

    it('the route renders the recorder behind requireCronSecret (guard + data source wired)', () => {
        const content = fs.readFileSync(ROUTE_FILE, 'utf8');
        expect(content).toContain('requireCronSecret');
        expect(content).toMatch(/getBaseline|formatBaseline/);
    });

    it('gap-register records the harvest-path GAP-5 as fixed', () => {
        // Anchored on the full heading: the register carries TWO distinct
        // "GAP-5" entries (offline-first, and this harvest-path one) — the
        // collision is disclosed in the register, renumbering is the
        // arbiter's call.
        const section = REGISTER.split('## GAP-5 — No production harvest path')[1]?.split('## GAP-6')[0] ?? '';
        expect(section).toMatch(/Status:\s*fixed/);
    });
});
