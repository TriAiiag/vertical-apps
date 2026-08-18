/**
 * L0-GRAD: The Graduation Rule (L2/L3 findings MUST become L0/L1 gates)
 *
 * This is the gate Workflow v6 is MISSING. v6 has L0 architecture gates and
 * Phase 4 "hats" (L2) and post-incident regression (L3), but it never says:
 *
 *   "Every L2 hat finding and every L3 incident finding MUST, within 7 days,
 *    graduate to a mechanical L0 gate or L1 property test. Findings that
 *    cannot graduate are organizational debt that must be paid down or
 *    accepted in writing."
 *
 * Without this rule, L2/L3 become folklore — they catch a bug once, then
 * silently disappear. The bug class returns six months later.
 *
 * HOW THIS GATE WORKS:
 *   1. The PAST_INCIDENTS registry below lists every documented incident
 *      (R1..R10 from WORKFLOW-VALIDATION-RESULTS.md, plus any future ones
 *      added under docs/incidents/INC-NNNN-*.md).
 *   2. For each incident, a GRADUATED_TO entry names the mechanical gate
 *      (L0 test name or L1 property test name) that prevents the class.
 *   3. The gate verifies the named test actually EXISTS in the test suite.
 *   4. If an incident has NO graduated gate and is older than 7 days,
 *      the gate FAILS — forcing either graduation or explicit deferral.
 *
 * Reference: Alibaba SWE-CI (arXiv:2603.03823) "evolution testing" — they
 * run every PR against 233 days of commit history. Our analogue is: every
 * past incident is a permanent test, not a one-time write-up.
 */

import * as fs from 'fs';
import * as path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const TESTS_DIR = path.join(REPO_ROOT, 'apps', 'os-gateway', 'src', '__tests__');

type Tier = 'L0' | 'L1' | 'L2';
// L0 = architecture-derived mechanical gate (e.g. every route has auth).
// L1 = property-based / fuzz test (e.g. sign/verify round-trip for all keys).
// L2 = spec-coding gate (e.g. feature_scope.md must contain DONE_WHEN line).
// L3 incidents (production outages) graduate to one of the above; they are
// not themselves a tier because the whole point is that L3 is the SOURCE,
// not the destination.
interface Incident {
    id: string;              // 'R1' | 'INC-2026-007' | ...
    title: string;
    date: string;            // ISO date the incident was filed
    tier: Tier;              // what tier the graduated gate must be
    graduatedTo: string;     // name of the test/describe block that prevents this class
                             // empty string = NOT YET GRADUATED (will fail if >7 days old)
    deferralReason?: string; // optional: if deferred, the written justification
}

// ─────────────────────────────────────────────────────────────────────
// PAST_INCIDENTS — keep this list in sync with docs/incidents/ and the
// Retrospective Benchmark (WORKFLOW-VALIDATION-RESULTS.md).
// ─────────────────────────────────────────────────────────────────────
const PAST_INCIDENTS: Incident[] = [
    {
        id: 'R1',
        title: 'Re-invented farm_clips table when harvest_logs existed',
        date: '2026-07-12',
        tier: 'L0',
        graduatedTo: 'L0-Gate-5: No Duplicate Infrastructure',
    },
    {
        id: 'R2',
        title: 'HMAC sign/verify key asymmetry (sign used deviceUID, verify used NOTARY_HMAC_SECRET)',
        date: '2026-07-13',
        tier: 'L1',
        // ⚠️ GAP — R2 has NO graduated gate. Phase 2 "Move 5" is reasoning, not a gate.
        // This is the canonical example of a bug class that WILL recur.
        graduatedTo: 'L1 Property: HMAC Sign/Verify Round-Trip (R2 graduation)',
    },
    {
        id: 'R3',
        title: 'Removed GET /api/cron/simulate-tick handler that admin page called',
        date: '2026-07-13',
        tier: 'L0',
        graduatedTo: 'L0-Gate-1: Authorization Matrix', // partial — caller-trace is still Phase 1, not L0
        deferralReason:
            'Auth matrix catches auth gaps but NOT removed-endpoint gaps. ' +
            'Need a separate L0 gate: "every fetch() call in src/ resolves to an existing route.ts".',
    },
    {
        id: 'R4',
        title: 'Added requireFarmerSession to /api/whisper/detect but callers had no Bearer',
        date: '2026-07-13',
        tier: 'L0',
        graduatedTo: '', // no gate yet — relies on Phase 4 Blast-Radius (reasoning)
        deferralReason:
            'Should graduate to L0 gate: "every route guard G must be paired with ' +
            'caller code that sends the corresponding credential". Crawl fetch() callers.',
    },
    {
        id: 'R5',
        title: 'GPS coordinates visible to customers (DPDP violation)',
        date: '2026-07-14',
        tier: 'L0',
        graduatedTo: 'L0-Gate-2: Privacy Field Projection',
    },
    {
        id: 'R6',
        title: 'Supabase Storage would exhaust at 100 farmers × 3 clips/day',
        date: '2026-07-14',
        tier: 'L0',
        graduatedTo: '', // no gate — relies on Phase 2 Move 4 (reasoning)
        deferralReason:
            'Should graduate to L0 gate: "any new Supabase Storage upload path must ' +
            'declare a retention policy + max-bytes-per-tenant in a STORAGE_POLICY.md header". ' +
            'Crawl upload-clip / farm-media routes.',
    },
    {
        id: 'R7',
        title: 'Content moderation (pending_review) defeated the feature purpose',
        date: '2026-07-14',
        tier: 'L2',
        graduatedTo: '', // This is a spec-correctness issue — feature_scope.md is the closest thing
        deferralReason:
            'Spec-coding gap (Tencent CodeBuddy pattern). Should graduate to: ' +
            'feature_scope.md must include a "DONE_WHEN" line with a mechanically ' +
            'checkable assertion (e.g., "customers see clips within 5 min of upload").',
    },
    {
        id: 'R8',
        title: 'crypto.randomUUID() used without fallback on rural Android WebView',
        date: '2026-07-15',
        tier: 'L0',
        graduatedTo: '', // no gate — relies on Phase 4 Mobile Eng hat (reasoning)
        deferralReason:
            'Should graduate to L0 gate: "no use of crypto.randomUUID, ' +
            'structuredClone, Array.at, etc. without a feature-detect + polyfill import". ' +
            'Maintain a BROWSER_COMPAT.md baseline (Chrome 88+ = rural Android 2021).',
    },
    {
        id: 'R9',
        title: 'verifyAdminSession not awaited — !Promise is always false, auth bypass',
        date: '2026-07-15',
        tier: 'L0',
        graduatedTo: 'L0-Gate-1: Authorization Matrix', // partial — only catches "no guard", not "unguarded guard"
        deferralReason:
            'Partial coverage. Need an L1 property test: for each auth-guarded route R, ' +
            'simulate calling R without credentials and assert response.status === 401. ' +
            'Catches the not-awaited case (real request returns 200, not the type system).',
    },
    {
        id: 'R10',
        title: 'Eval suite hardcoded Windows paths — crashed on Linux/CI',
        date: '2026-07-15',
        tier: 'L0',
        graduatedTo: '', // relies on Phase 7 convergence gate (pasted output required)
        deferralReason:
            'Should graduate to L0 gate: "no occurrence of C:\\\\ or /Users/ in ' +
            'src/ or scripts/. All paths via path.join + process.cwd()."',
    },
];

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

describe('L0-GRAD: Graduation Rule (every incident → mechanical gate)', () => {
    test('PAST_INCIDENTS registry is non-empty and well-formed', () => {
        expect(PAST_INCIDENTS.length).toBeGreaterThanOrEqual(10);
        for (const inc of PAST_INCIDENTS) {
            expect(inc.id).toMatch(/^(R\d+|INC-\d{4}-\d+)$/);
            expect(['L0', 'L1', 'L2']).toContain(inc.tier);
            expect(Date.parse(inc.date)).not.toBeNaN();
        }
    });

    test('Every incident older than 7 days has either a graduated gate OR a written deferral', () => {
        const now = Date.now();
        const violations: string[] = [];

        for (const inc of PAST_INCIDENTS) {
            const ageMs = now - Date.parse(inc.date);
            const isStale = ageMs > SEVEN_DAYS_MS;

            if (!isStale) continue; // grace period — recent incidents can still be in flight

            const hasGraduated = inc.graduatedTo.trim().length > 0;
            const hasDeferral = (inc.deferralReason ?? '').trim().length > 0;

            if (!hasGraduated && !hasDeferral) {
                violations.push(
                    `${inc.id} (${inc.title}) — filed ${inc.date}, ` +
                    `${Math.floor(ageMs / (24 * 60 * 60 * 1000))}d old, NO graduated gate AND NO deferral`
                );
            }
        }

        expect(violations).toEqual([]);
    });

    test('Every named graduatedTo gate actually exists in the test suite', () => {
        // Read every test file once and concatenate.
        const allTestCode = fs
            .readdirSync(TESTS_DIR)
            .filter(f => f.endsWith('.test.ts'))
            .map(f => fs.readFileSync(path.join(TESTS_DIR, f), 'utf-8'))
            .join('\n');

        const missing: string[] = [];
        for (const inc of PAST_INCIDENTS) {
            if (!inc.graduatedTo) continue;
            // The graduatedTo string should appear as a describe() or test() label
            // somewhere in the test suite.
            const needle = inc.graduatedTo.replace(/^L0-Gate-\d+:\s*/, '').replace(/^L0-GRAD:\s*/, '');
            // Match either the full label or the descriptive part.
            const re = new RegExp(
                `(describe|test)\\(['"\`]\\s*(L0-Gate-\\d+:\\s*)?${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
                'i'
            );
            if (!re.test(allTestCode)) {
                missing.push(`${inc.id} says graduatedTo="${inc.graduatedTo}" but no such gate found in ${TESTS_DIR}`);
            }
        }

        expect(missing).toEqual([]);
    });

    test('Deferrals are time-bounded — no deferral may be older than 30 days', () => {
        // Deferral is debt. It cannot be permanent. If a deferral is older
        // than 30 days, it must either graduate OR be escalated to a human
        // ADR (`docs/adr/NNNN-accepted-risk.md`).
        const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
        const now = Date.now();
        const adrDir = path.join(REPO_ROOT, 'docs', 'adr');
        const adrIndex = fs.existsSync(adrDir)
            ? fs.readdirSync(adrDir).join('\n')
            : '';

        const stale: string[] = [];
        for (const inc of PAST_INCIDENTS) {
            if (!inc.deferralReason) continue;
            const ageMs = now - Date.parse(inc.date);
            if (ageMs <= THIRTY_DAYS_MS) continue;

            // Look for a corresponding ADR — accept any file mentioning the incident ID.
            const re = new RegExp(inc.id, 'i');
            if (!re.test(adrIndex)) {
                stale.push(
                    `${inc.id} deferred for ${Math.floor(ageMs / (24 * 60 * 60 * 1000))}d ` +
                    `with no ADR in docs/adr/. Either graduate it or write ` +
                    `docs/adr/NNNN-accepted-risk-${inc.id}.md accepting the risk.`
                );
            }
        }

        expect(stale).toEqual([]);
    });
});

// ════════════════════════════════════════════════════════════════════
// RUNTIME BEHAVIOR NOTICE
// ════════════════════════════════════════════════════════════════════
// As of commit date, this gate WILL FAIL on the existing codebase because:
//   - R2 (HMAC asymmetry) is deferred, no ADR exists, age > 30 days
//   - R3 (simulate-tick) graduation is partial (auth matrix only)
//   - R4 (whisper/detect auth) is deferred, no ADR
//   - R6 (storage scale) is deferred, no ADR
//   - R7 (content moderation) is deferred, no ADR
//   - R8 (crypto.randomUUID) is deferred, no ADR
//   - R10 (Windows paths) is deferred, no ADR
//
// This is INTENTIONAL. The failure is the point — it makes the
// graduation debt visible. Two paths to green:
//   (a) Write the missing gates (preferred — pays down the debt)
//   (b) Write ADRs accepting the risk for each deferral (honest bookkeeping)
//
// Do NOT delete these tests. Do NOT silence them with .skip. Either
// graduate or accept. There is no third option.
// ════════════════════════════════════════════════════════════════════
