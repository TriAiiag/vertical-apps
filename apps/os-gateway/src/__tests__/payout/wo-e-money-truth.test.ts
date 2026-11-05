/**
 * WO-E money-truth pack — F-01 payout-KYC use-time gate + F-02 COD undo
 * single-RPC + F-04 drift-monitor fail-loud (r234, issue #103).
 *
 * Regression-first: this file was written and run against the defective
 * code BEFORE the fixes landed (the failing run is archived in the PR body)
 * — the house method both external audits endorsed.
 *
 * F-01 (byte-verified at main @ 902d900, r231/r233): the payout-setup POST
 * gated on farmers.kyc_status — a column NO migration ever creates — so on a
 * migrations-built DB every save 403s (PGRST204 -> farmerCheck == null).
 * Stacked defects: vocabulary mismatch ('verified' vs schema's
 * UNVERIFIED/VERIFIED), circular self-stamp (the same request that gates
 * on payout_kyc_status writes payout_kyc_status='VERIFIED'), and the eval
 * "verifying" all of it was word-presence-only and defined twice.
 * Fix (Option A, settled r233): config-time gate REMOVED (stored payout
 * details are inert — last-mile disbursement is manual per A-⑼); KYC is
 * enforced where money MOVES: release_escrow_for_order forces
 * HELD_FOR_REVIEW for unverified farmers, and the admin payout-review
 * approve refuses until payout_kyc_status='VERIFIED'.
 *
 * F-02 (byte-verified at main @ 902d900): the undo-cod-collected route
 * flipped payment_status, then reversed the ESCROW_HOLD in a SECOND
 * statement and only console.error'd on failure — returning success with a
 * corrupted ledger. No fulfillment check, no settlement guard. Fix: single
 * RPC undo_cod_collection(p_order_id) — FOR UPDATE lock, COD_PAID + 24h
 * window + fulfillment (COMPLETED/CANCELLED refused) + settlement
 * (ESCROW_RELEASE / payouts refused) guards, and the payment flip +
 * hold reversal land in ONE transaction.
 *
 * F-04 (byte-verified at main @ 902d900): db-drift-monitor.yml exited 0
 * when SUPABASE_DB_URL was missing — a green checkmark certifying nothing
 * (the r226 green-must-mean-green lesson). Fix: exit 1, NOT_VERIFIED
 * banner, intended daily-red until the owner sets the secret.
 */

import * as fs from 'fs';
import * as path from 'path';
import { NextRequest } from "next/server";

jest.mock("@/lib/supabase");
jest.mock("@/lib/security/route-guards", () => ({
    verifyAdminSession: jest.fn(),
}));
jest.mock("@/lib/security/rate-limit", () => ({
    checkRateLimit: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/lib/integrations/whatsapp", () => ({
    sendWhatsAppAlert: jest.fn().mockResolvedValue({}),
}));
jest.mock("@/lib/sentry/error-monitor", () => ({
    withErrorMonitoring: (_fn: any) => _fn,
}));
jest.mock("@/lib/security/with-auth", () => ({
    // Passthrough: inject a farmer session (the auth seam has its own suites).
    withFarmerAuth: (handler: any) =>
        async (req: any, ctx: any) =>
            handler({ userId: "55555555-5555-4555-8555-555555555555" }, req, ctx),
}));
jest.mock("@/lib/security/field-crypto", () => ({
    // Stub: the real module is fail-closed without FIELD_ENCRYPTION_KEY and
    // has its own roundtrip suite; these tests pin payload SHAPE, not cipher
    // output.
    BankAccountCrypto: { encrypt: (s: string) => `enc:${s}`, mask: () => "****" },
    IfscCrypto: { encrypt: (s: string) => `enc:${s}`, mask: () => "****" },
}));

import { POST as payoutSetupPOST, GET as payoutSetupGET } from "../../app/api/farmer/payout-setup/route";
import { POST as undoCodPOST } from "../../app/api/admin/orders/[id]/undo-cod-collected/route";
import { POST as payoutReviewPOST } from "../../app/api/admin/payouts/[id]/review/route";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";

const ORDER_ID = "33333333-3333-4333-8333-333333333333";
const PAYOUT_ID = "44444444-4444-4444-8444-444444444444";
const FARMER_ID = "55555555-5555-4555-8555-555555555555";
const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');

// ────────────────────────────────────────────────────────────────────────────
// Part 1 — Static pins: the WO-E migrations, both trees, load-bearing shape
// ────────────────────────────────────────────────────────────────────────────

describe('WO-E migration pins (both trees byte-identical)', () => {
    const kycMig = '20261104000000_wo_e_payout_kyc_use_time_gate.sql';
    const undoMig = '20261104000001_wo_e_undo_cod_collection.sql';
    const queueMig = '20261104000002_wo_e_queue_kyc_boundary.sql';
    const kycFlowMig = '20261104000003_wo_e_kyc_verification_workflow.sql';
    const trees = [
        path.join(REPO_ROOT, 'supabase', 'migrations'),
        path.join(REPO_ROOT, 'apps', 'os-gateway', 'supabase', 'migrations'),
    ];

    test.each(trees)('all four WO-E migrations exist: %s', (dir) => {
        expect(fs.existsSync(path.join(dir, kycMig))).toBe(true);
        expect(fs.existsSync(path.join(dir, undoMig))).toBe(true);
        expect(fs.existsSync(path.join(dir, queueMig))).toBe(true);
        expect(fs.existsSync(path.join(dir, kycFlowMig))).toBe(true);
    });

    test('the two trees are byte-identical for all four WO-E migrations', () => {
        for (const mig of [kycMig, undoMig, queueMig, kycFlowMig]) {
            const a = fs.readFileSync(path.join(trees[0], mig));
            const b = fs.readFileSync(path.join(trees[1], mig));
            expect(a.equals(b)).toBe(true);
        }
    });

    test('F-01: release RPC forces HELD_FOR_REVIEW for unverified payout KYC', () => {
        const sql = fs.readFileSync(path.join(trees[0], kycMig), 'utf8');
        // The use-time gate: per-farmer payout_kyc_status fetched from the
        // canonical column, then rechecked at the money-movement decision
        // (release) — vocabulary IS DISTINCT FROM 'VERIFIED' (schema-true,
        // uppercase; NULL lands safely on the unverified side).
        expect(sql).toMatch(/SELECT f\.payout_kyc_status\s+INTO v_kyc_status/);
        expect(sql).toMatch(/v_kyc_status IS DISTINCT FROM 'VERIFIED'/);
        // And it forces the review bucket, not a refusal — the farmer's
        // money still enters the payouts ledger, gated for human review.
        expect(sql).toMatch(/HELD_FOR_REVIEW/);
        // The recheck reads the farmers table inside the release function.
        expect(sql).toMatch(/FROM public\.farmers/);
        // Security posture: service_role-only, house pattern.
        expect(sql).toMatch(/REVOKE EXECUTE/);
        expect(sql).toMatch(/GRANT EXECUTE[^\n]*service_role/);
    });

    test('F-02: undo_cod_collection is a single locked transaction with all four guards', () => {
        const sql = fs.readFileSync(path.join(trees[0], undoMig), 'utf8');
        // Single RPC, row locked.
        expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.undo_cod_collection/);
        expect(sql).toMatch(/FOR UPDATE/);
        // Guard 1: rail + state rechecked under lock.
        expect(sql).toMatch(/payment_method <> 'COD'/);
        expect(sql).toMatch(/payment_status <> 'COD_PAID'/);
        // Guard 2: the 24h window (same clock the route used: updated_at).
        expect(sql).toMatch(/INTERVAL '24 hours'/);
        // Guard 3: fulfillment — terminal statuses refuse.
        expect(sql).toMatch(/status IN \('COMPLETED', 'CANCELLED'\)/);
        // Guard 4: settlement — released or paid-out orders refuse.
        expect(sql).toMatch(/'ESCROW_RELEASE'/);
        expect(sql).toMatch(/FROM public\.payouts/);
        // The payment flip AND the hold reversal both live inside the RPC —
        // one transaction, no second-statement success-lie.
        expect(sql).toMatch(/payment_status = 'COD_PENDING'/);
        expect(sql).toMatch(/type = 'ESCROW_HOLD'/);
        expect(sql).toMatch(/'REVERSED'/);
        // Fail-loud reasons for every refusal (operators can act on them).
        expect(sql).toContain("'undo_window_expired'");
        expect(sql).toContain("'order_terminal'");
        expect(sql).toContain("'already_released'");
        expect(sql).toContain("'already_paid_out'");
        // Security posture: service_role-only, house pattern.
        expect(sql).toMatch(/REVOKE EXECUTE/);
        expect(sql).toMatch(/GRANT EXECUTE[^\n]*service_role/);
    });

    test('r242: the queue boundary closes the pre-existing queue bypass', () => {
        const sql = fs.readFileSync(path.join(trees[0], queueMig), 'utf8');
        // Claim joins farmers and requires VERIFIED — old PENDING rows of
        // unverified farmers are not claimable.
        expect(sql).toMatch(/f\.payout_kyc_status = 'VERIFIED'/);
        // Settle rechecks KYC under the row lock with a STRUCTURED refusal.
        expect(sql).toContain("'kyc_hold', true");
        // Existing queue rows are quarantined once, via a reusable sweep.
        expect(sql).toMatch(/quarantine_unverified_pending_payouts/);
        // Privileges enumerate pg_proc — no static signatures (AGENTS.md §2).
        expect(sql).toMatch(/pg_get_function_identity_arguments/);
    });

    test('r242: COD undo invariants + the dedicated collection clock + one-transaction mark', () => {
        const sql = fs.readFileSync(path.join(trees[0], undoMig), 'utf8');
        // The immutable clock, written only by mark_cod_collection.
        expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS cod_collected_at TIMESTAMPTZ/);
        expect(sql).toMatch(/v_window_clock := COALESCE\(v_order\.cod_collected_at, v_order\.updated_at\)/);
        // The hold invariant: post-r242 collection with zero holds refuses;
        // legacy no-hold proceeds but SAYS so.
        expect(sql).toContain("'hold_invariant_violation'");
        expect(sql).toContain("'legacy_no_hold'");
        expect(sql).toMatch(/v_holds_reversed <> v_pending_holds/);
        // The mark side is one transaction too (flip + clock + hold).
        expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.mark_cod_collection/);
        expect(sql).toMatch(/cod_collected_at = NOW\(\)/);
    });

    test('r242: the KYC verification workflow is an auditable single door', () => {
        const sql = fs.readFileSync(path.join(trees[0], kycFlowMig), 'utf8');
        expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.payout_kyc_verifications/);
        expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.verify_farmer_payout_kyc/);
        // Every decision is attributable: actor identity is mandatory.
        expect(sql).toMatch(/actor identity is mandatory/);
        // The vocabulary is closed.
        expect(sql).toMatch(/decision IN \('VERIFIED', 'REJECTED', 'SUSPENDED'\)/);
        // Farmers can read their own decisions; only service_role writes.
        expect(sql).toMatch(/farmers read own payout KYC decisions/);
        expect(sql).toMatch(/pg_get_function_identity_arguments/);
    });
});

// ────────────────────────────────────────────────────────────────────────────
// Part 2 — F-01 route↔schema integration test (the CLASS fix)
// ────────────────────────────────────────────────────────────────────────────
// Both external audits flagged this class: routes selecting columns no
// migration creates (PGRST204 -> null row -> wrong-code-path). The phantom
// farmers.kyc_status was the live instance. This test builds the REAL
// farmers column set from the migration chain and holds every column the
// payout-setup route touches against it.

describe('route↔schema integration: payout-setup vs the migration chain', () => {
    const MIG_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');

    function farmersColumnsFromMigrations(): Set<string> {
        const cols = new Set<string>();
        const files = fs.readdirSync(MIG_DIR).filter(f => f.endsWith('.sql')).sort();
        for (const f of files) {
            const sql = fs.readFileSync(path.join(MIG_DIR, f), 'utf8');
            // CREATE TABLE block
            const create = sql.match(/CREATE TABLE IF NOT EXISTS farmers \(([\s\S]*?)\n\);/);
            if (create) {
                for (const line of create[1].split('\n')) {
                    const m = line.trim().match(/^([a-z_][a-z0-9_]*)\s+(?:UUID|TEXT|TIMESTAMPTZ|INTEGER|BIGINT|BOOLEAN|DOUBLE PRECISION|JSONB|NUMERIC|TEXT\[\]|DATE)/);
                    if (m) cols.add(m[1]);
                }
            }
            // ALTER TABLE ... ADD COLUMN (single and comma-listed forms; in a
            // comma list every piece repeats the ADD COLUMN prefix)
            const alterRe = /ALTER TABLE (?:public\.)?farmers\s+ADD COLUMN IF NOT EXISTS ([\s\S]*?);/g;
            let am: RegExpExecArray | null;
            while ((am = alterRe.exec(sql)) !== null) {
                for (const piece of am[1].split(',')) {
                    const cleaned = piece.trim().replace(/^(?:ADD COLUMN IF NOT EXISTS|ADD COLUMN)\s+/i, '');
                    const cm = cleaned.match(/^([a-z_][a-z0-9_]*)\s+/);
                    if (cm) cols.add(cm[1]);
                }
            }
        }
        return cols;
    }

    test('the migration chain creates the payout vocabulary the route touches', () => {
        const cols = farmersColumnsFromMigrations();
        for (const required of [
            'payout_upi_id', 'bank_account_number', 'bank_account_number_encrypted',
            'bank_ifsc_code', 'bank_ifsc_encrypted', 'payout_kyc_status',
            'payout_upi_pending', 'payout_upi_change_requested_at', 'phone',
        ]) {
            expect(cols.has(required)).toBe(true);
        }
    });

    test('every farmers column the route selects/updates EXISTS in the migration chain', () => {
        const routePath = path.join(REPO_ROOT, 'apps', 'os-gateway', 'src', 'app', 'api', 'farmer', 'payout-setup', 'route.ts');
        const src = fs.readFileSync(routePath, 'utf8');
        const cols = farmersColumnsFromMigrations();

        // Column lists inside .select("...") on the farmers table.
        const violations: string[] = [];
        const selectRe = /\.select\("([^"]+)"\)/g;
        let m: RegExpExecArray | null;
        while ((m = selectRe.exec(src)) !== null) {
            for (const raw of m[1].split(',')) {
                const col = raw.trim().split(/\s+as\s+/)[0].trim();
                if (!col) continue;
                if (!cols.has(col)) violations.push(`select: ${col}`);
            }
        }
        // Keys written into .update({...}) payloads.
        const updateRe = /\.update\(\{([\s\S]*?)\}\)/g;
        while ((m = updateRe.exec(src)) !== null) {
            for (const line of m[1].split('\n')) {
                const km = line.match(/^\s*([a-z_][a-z0-9_]*):\s/);
                if (km && !cols.has(km[1])) violations.push(`update: ${km[1]}`);
            }
        }
        expect(violations).toEqual([]);
    });

    test('the phantom farmers.kyc_status stays DEAD — no route may select it', () => {
        const routesDir = path.join(REPO_ROOT, 'apps', 'os-gateway', 'src', 'app', 'api', 'farmer');
        const offenders: string[] = [];
        const walk = (dir: string) => {
            for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
                const p = path.join(dir, e.name);
                if (e.isDirectory()) walk(p);
                else if (e.name === 'route.ts') {
                    const src = fs.readFileSync(p, 'utf8');
                    // Negative lookbehind: payout_kyc_status is the REAL
                    // column; the phantom is a bare kyc_status select.
                    if (/select\([^)]*(?<!payout_)kyc_status/.test(src)) offenders.push(path.relative(REPO_ROOT, p));
                }
            }
        };
        walk(routesDir);
        expect(offenders).toEqual([]);
    });
});

// ────────────────────────────────────────────────────────────────────────────
// Part 3 — F-01 route behavior: save allowed, no self-stamp, honest status
// ────────────────────────────────────────────────────────────────────────────

let mockSupabase: any;

function buildChain(terminal: any, singleResult: any) {
    return {
        select: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        insert: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        single: jest.fn().mockImplementation(() => Promise.resolve(singleResult)),
        then: jest.fn().mockImplementation((resolve: (v: any) => void) => resolve(terminal)),
    };
}

function setupPayoutSetupSupabase(opts: { farmer?: any; updated?: any }) {
    const farmerSingle = { data: opts.farmer ?? { phone: '+919999999999', payout_kyc_status: 'UNVERIFIED' }, error: null };
    const updateSingle = { data: opts.updated ?? { id: FARMER_ID, payout_kyc_status: 'UNVERIFIED', payout_upi_pending: 'new@upi' }, error: null };
    const chains: Record<string, any> = {
        farmers: buildChain({ data: [{ id: FARMER_ID }], error: null }, farmerSingle),
    };
    // The update chain needs a second .single() result (the POST's update
    // returns the updated row); the route reuses the same builder, so wire
    // .single per call site via the shared chain — mock returns farmerSingle
    // for the pre-read and updateSingle for the update by call order.
    let singleCall = 0;
    chains.farmers.single = jest.fn().mockImplementation(() => {
        singleCall += 1;
        return Promise.resolve(singleCall === 1 ? farmerSingle : updateSingle);
    });
    mockSupabase = { from: jest.fn().mockImplementation((t: string) => chains[t] ?? buildChain({ data: [], error: null }, { data: null, error: null })) };
    (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
    return chains;
}

const farmerReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/farmer/payout-setup', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', 'x-test-user': FARMER_ID },
    }) as any;

describe('POST /api/farmer/payout-setup — F-01 Option A (use-time gate)', () => {
    beforeEach(() => { jest.clearAllMocks(); });

    it('ALLOWS the save for an UNVERIFIED farmer — no config-time 403 brick', async () => {
        // On the defective code the pre-read returns a row WITHOUT kyc_status
        // (the column does not exist) -> 403. The fix must let the save through.
        const chains = setupPayoutSetupSupabase({});
        const res = await payoutSetupPOST(farmerReq({ payout_upi_id: 'farmer@oksbi' }), {} as any);
        expect(res.status).toBe(200);
        // The save actually happened.
        expect(chains.farmers.update).toHaveBeenCalled();
    });

    it('NEVER self-stamps payout_kyc_status — the status stays honestly UNVERIFIED', async () => {
        const chains = setupPayoutSetupSupabase({});
        const res = await payoutSetupPOST(farmerReq({ payout_upi_id: 'farmer@oksbi' }), {} as any);
        expect(res.status).toBe(200);
        const payload = (chains.farmers.update as jest.Mock).mock.calls[0][0] as Record<string, unknown>;
        expect(payload).not.toHaveProperty('payout_kyc_status');
    });

    it('keeps the UPI cooling stage and crypto writes (adjacent behavior must not regress)', async () => {
        const chains = setupPayoutSetupSupabase({});
        const res = await payoutSetupPOST(farmerReq({
            payout_upi_id: 'farmer@oksbi',
            bank_account_number: '123456789012',
            bank_ifsc_code: 'SBIN0001234',
        }), {} as any);
        expect(res.status).toBe(200);
        const payload = (chains.farmers.update as jest.Mock).mock.calls[0][0] as Record<string, unknown>;
        expect(payload).toHaveProperty('payout_upi_pending', 'farmer@oksbi');
        expect(payload).toHaveProperty('payout_upi_change_requested_at');
        expect(payload).toHaveProperty('bank_account_number_encrypted');
        expect(payload).toHaveProperty('bank_ifsc_encrypted');
        // Legacy plaintext columns are blanked, not written.
        expect(payload['bank_account_number']).toBeNull();
        expect(payload['bank_ifsc_code']).toBeNull();
    });

    it('rejects malformed UPI / IFSC before any DB write (input validation intact)', async () => {
        const chains = setupPayoutSetupSupabase({});
        const res = await payoutSetupPOST(farmerReq({ payout_upi_id: 'not a vpa' }), {} as any);
        expect(res.status).toBe(400);
        expect(chains.farmers.update).not.toHaveBeenCalled();
    });
});

// ────────────────────────────────────────────────────────────────────────────
// Part 4 — F-02 route behavior: single-RPC wiring + reason mapping
// ────────────────────────────────────────────────────────────────────────────

const adminReq = () =>
    new NextRequest(`http://localhost:3000/api/admin/orders/${ORDER_ID}/undo-cod-collected`, {
        method: 'POST',
    }) as any;

const routeCtx = () => ({ params: Promise.resolve({ id: ORDER_ID }) });

function setupUndoSupabase(opts: { order?: any; rpcResult?: any; rpcError?: any }) {
    const orderSingle = { data: opts.order ?? {
        payment_method: 'COD', payment_status: 'COD_PAID', updated_at: new Date().toISOString(),
    }, error: null };
    const chains: Record<string, any> = {
        orders: buildChain({ data: [{ id: ORDER_ID }], error: null }, orderSingle),
        escrow_ledger: buildChain({ data: [], error: null }, { data: null, error: null }),
    };
    mockSupabase = {
        from: jest.fn().mockImplementation((t: string) => chains[t]),
        rpc: jest.fn().mockResolvedValue(
            opts.rpcError
                ? { data: null, error: opts.rpcError }
                : { data: opts.rpcResult ?? { order_id: ORDER_ID, undone: true, holds_reversed: 1 }, error: null }
        ),
    };
    (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
    return chains;
}

describe('POST /api/admin/orders/[id]/undo-cod-collected — F-02 single-RPC', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (verifyAdminSession as jest.Mock).mockResolvedValue(true);
    });

    it('delegates the ENTIRE mutation to undo_cod_collection (one transaction)', async () => {
        const chains = setupUndoSupabase({});
        const res = await undoCodPOST(adminReq(), routeCtx());
        expect(res.status).toBe(200);
        expect(mockSupabase.rpc).toHaveBeenCalledWith('undo_cod_collection', { p_order_id: ORDER_ID });
        // The route must NOT mutate orders or escrow_ledger directly anymore
        // — the second-statement success-lie is the defect being buried.
        expect(chains.orders.update).not.toHaveBeenCalled();
        expect(chains.escrow_ledger.update).not.toHaveBeenCalled();
    });

    it.each([
        ['undo_window_expired', 403],
        ['order_terminal', 409],
        ['already_released', 409],
        ['already_paid_out', 409],
        ['not_cod_paid', 409],
        ['not_cod_rail', 400],
    ])('maps RPC reason %s -> HTTP %i', async (reason: string, code: number) => {
        setupUndoSupabase({ rpcResult: { order_id: ORDER_ID, undone: false, reason } });
        const res = await undoCodPOST(adminReq(), routeCtx());
        expect(res.status).toBe(code);
        const body = await res.json();
        expect(JSON.stringify(body)).toContain(reason);
    });

    it('FAILS LOUD on RPC transport error — never success-with-corrupted-ledger', async () => {
        setupUndoSupabase({ rpcError: { message: 'connection reset' } });
        const res = await undoCodPOST(adminReq(), routeCtx());
        expect(res.status).toBe(500);
    });

    it('keeps the route-level fast-fail: invalid transition never reaches the RPC', async () => {
        setupUndoSupabase({ order: { payment_method: 'RAZORPAY', payment_status: 'PAID', updated_at: new Date().toISOString() } });
        const res = await undoCodPOST(adminReq(), routeCtx());
        expect(res.status).toBe(400);
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('keeps the route-level fast-fail: expired 24h window never reaches the RPC', async () => {
        setupUndoSupabase({ order: { payment_method: 'COD', payment_status: 'COD_PAID', updated_at: new Date(Date.now() - 25 * 3600 * 1000).toISOString() } });
        const res = await undoCodPOST(adminReq(), routeCtx());
        expect(res.status).toBe(403);
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });
});

// ────────────────────────────────────────────────────────────────────────────
// Part 5 — F-01 disbursement gate: admin payout review refuses unverified KYC
// ────────────────────────────────────────────────────────────────────────────

const reviewReq = (body: any) =>
    new NextRequest(`http://localhost:3000/api/admin/payouts/${PAYOUT_ID}/review`, {
        method: 'POST',
        body: JSON.stringify(body),
    }) as any;

const reviewCtx = () => ({ params: Promise.resolve({ id: PAYOUT_ID }) });

function setupReviewSupabase(opts: { farmerKyc?: string }) {
    const payoutSingle = { data: {
        id: PAYOUT_ID, farmer_id: FARMER_ID, order_id: ORDER_ID, amount: 500000, status: 'HELD_FOR_REVIEW',
    }, error: null };
    const farmerSingle = { data: { id: FARMER_ID, payout_kyc_status: opts.farmerKyc ?? 'UNVERIFIED' }, error: null };
    const chains: Record<string, any> = {
        payouts: buildChain({ data: [{ id: PAYOUT_ID }], error: null }, payoutSingle),
        farmers: buildChain({ data: [{ id: FARMER_ID }], error: null }, farmerSingle),
    };
    // payouts update returns an array (route reads updated[0]); wire .single
    // for the read and the then/terminal for the update via select chain.
    chains.payouts.update = jest.fn().mockReturnThis();
    chains.payouts.select = jest.fn().mockReturnThis();
    chains.payouts.eq = jest.fn().mockReturnThis();
    mockSupabase = { from: jest.fn().mockImplementation((t: string) => chains[t]) };
    (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
    return chains;
}

describe('POST /api/admin/payouts/[id]/review — F-01 KYC gate at money movement', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (verifyAdminSession as jest.Mock).mockResolvedValue(true);
    });

    it('REFUSES (403) approve when the farmer payout KYC is UNVERIFIED', async () => {
        const chains = setupReviewSupabase({ farmerKyc: 'UNVERIFIED' });
        const res = await payoutReviewPOST(reviewReq({ action: 'approve' }), reviewCtx());
        expect(res.status).toBe(403);
        expect(chains.payouts.update).not.toHaveBeenCalled();
    });

    it('ALLOWS approve when the farmer payout KYC is VERIFIED', async () => {
        const chains = setupReviewSupabase({ farmerKyc: 'VERIFIED' });
        const res = await payoutReviewPOST(reviewReq({ action: 'approve' }), reviewCtx());
        expect(res.status).toBe(200);
        expect(chains.payouts.update).toHaveBeenCalled();
    });

    it('still allows REJECT for an unverified farmer (terminal, no money moves)', async () => {
        const chains = setupReviewSupabase({ farmerKyc: 'UNVERIFIED' });
        const res = await payoutReviewPOST(reviewReq({ action: 'reject', note: 'kyc stale' }), reviewCtx());
        expect(res.status).toBe(200);
        expect(chains.payouts.update).toHaveBeenCalled();
    });
});

// ────────────────────────────────────────────────────────────────────────────
// Part 6 — F-04: the drift monitor must fail loud, never certify silently
// ────────────────────────────────────────────────────────────────────────────

describe('db-drift-monitor.yml — green must mean green (F-04)', () => {
    const wf = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'db-drift-monitor.yml'), 'utf8');

    it('exits 1 (NOT exit 0) when SUPABASE_DB_URL is missing', () => {
        expect(wf).toMatch(/if \[ -z "\$SUPABASE_DB_URL" \]; then/);
        expect(wf).toMatch(/exit 1/);
        expect(wf).not.toMatch(/exit 0/);
    });

    it('says NOT_VERIFIED — the refusal is operator-readable', () => {
        expect(wf).toContain('NOT_VERIFIED');
        expect(wf).toContain('refuses to certify');
    });
});

// ────────────────────────────────────────────────────────────────────────────
// Part 7 — the eval itself: de-duplicated and schema-presence, not word-presence
// ────────────────────────────────────────────────────────────────────────────

describe('jayeon_evals.py — Sprint M payout KYC eval (F-01 eval repair)', () => {
    const evalSrc = fs.readFileSync(path.join(REPO_ROOT, '.agents', 'evals', 'jayeon_evals.py'), 'utf8');

    it('is defined EXACTLY once (the shadow-duplicate is gone)', () => {
        const count = (evalSrc.match(/def eval_sprint_m_payout_kyc_verification/g) || []).length;
        expect(count).toBe(1);
    });

    it('checks the migration chain (schema-presence), not word-presence in the route', () => {
        // The repaired eval must build the farmers column set from the
        // migrations directory — the same class-level fix as Part 2.
        expect(evalSrc).toMatch(/migrations/);
        // And the word-presence tautology must be gone.
        expect(evalSrc).not.toMatch(/passed = "kyc_status" in no_comments and "verified" in no_comments/);
    });
});
