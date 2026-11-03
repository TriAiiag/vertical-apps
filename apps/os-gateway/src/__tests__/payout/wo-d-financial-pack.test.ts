/**
 * WO-D financial pack — P0-1 refund-after-payout guard + P0-3 COD settlement
 * lane pins (r228, issue #103).
 *
 * P0-1 (byte-verified at main @ 3199314): the admin refund route checked only
 * payment_status !== 'PAID'. An order released to farmer payout keeps
 * payment_status='PAID' (release never touches it), so a settled order could
 * be refunded again — the platform pays twice. The guard: AFTER the atomic
 * REFUND_INITIATED claim, check ESCROW_RELEASE / payouts; if settled, roll
 * back and refuse 409.
 *
 * P0-3: find_releaseable_orders gated on payment_status='PAID' (online rail
 * only) — a delivered, cash-collected COD order (COD_PAID) never entered the
 * release scan: the farmer's money had no system path to payout. The scan and
 * the release RPC now admit ('PAID', 'COD_PAID').
 *
 * Static pins mirror the payment-mirror.contract style: read the migration
 * files from BOTH trees and pin the load-bearing vocabulary, so neither the
 * SQL nor the route wiring can drift silently.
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
jest.mock("@/lib/os/whatsapp", () => ({
    sendTrackedWhatsApp: jest.fn().mockResolvedValue({}),
}));
jest.mock("@/lib/feature-flags", () => ({
    FEATURE_FLAGS: { loyaltyPoints: false },
}));
jest.mock("@/lib/sentry/error-monitor", () => ({
    withErrorMonitoring: (_fn: any) => _fn,
}));

import { POST } from "../../app/api/admin/orders/[id]/refund/route";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";

const ORDER_ID = "22222222-2222-4222-8222-222222222222";
const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');

// ────────────────────────────────────────────────────────────────────────────
// Part 1 — Static pins: the WO-D migrations, both trees, load-bearing shape
// ────────────────────────────────────────────────────────────────────────────

describe('WO-D migration pins (both trees byte-identical)', () => {
    const stateMig = '20261103000000_wo_d_partially_refunded_state.sql';
    const codMig = '20261103000001_wo_d_cod_release_lane.sql';
    const trees = [
        path.join(REPO_ROOT, 'supabase', 'migrations'),
        path.join(REPO_ROOT, 'apps', 'os-gateway', 'supabase', 'migrations'),
    ];

    test.each(trees)('state migration exists and adds PARTIALLY_REFUNDED via catalog swap: %s', (dir) => {
        const sql = fs.readFileSync(path.join(dir, stateMig), 'utf8');
        // Catalog-lookup drop (the 20260912000000 §3 house pattern — never
        // DROP CONSTRAINT by a guessed auto-generated name).
        expect(sql).toMatch(/pg_constraint/);
        expect(sql).toMatch(/DROP CONSTRAINT %I/);
        expect(sql).toContain("'PARTIALLY_REFUNDED'");
        // Full 8-value vocabulary, one CHECK.
        expect(sql.match(/orders_payment_status_allowed/g)).toHaveLength(1);
        expect(sql).toContain("'REFUND_INITIATED', 'PARTIALLY_REFUNDED'");
    });

    test('the two trees are byte-identical for both WO-D migrations', () => {
        for (const mig of [stateMig, codMig]) {
            const a = fs.readFileSync(path.join(trees[0], mig));
            const b = fs.readFileSync(path.join(trees[1], mig));
            expect(a.equals(b)).toBe(true);
        }
    });

    test('COD lane migration admits (PAID, COD_PAID) in scan AND release RPC', () => {
        const sql = fs.readFileSync(path.join(trees[0], codMig), 'utf8');
        // Scan: the admission set.
        expect(sql).toMatch(/payment_status IN \('PAID', 'COD_PAID'\)/);
        // Release: the same set rechecked under lock, with a fail-loud reason.
        expect(sql).toMatch(/payment_status NOT IN \('PAID', 'COD_PAID'\)/);
        expect(sql).toContain("'payment_status_not_releasable'");
        // D-2 established-farmer count is rail-blind now.
        const countMatches = sql.match(/AND o\.payment_status IN \('PAID', 'COD_PAID'\)/g) || [];
        expect(countMatches.length).toBeGreaterThanOrEqual(2); // release guard + established count
        // Security posture unchanged: service_role-only.
        expect(sql.match(/REVOKE EXECUTE/g)).toHaveLength(2);
        expect(sql.match(/GRANT EXECUTE[^\n]*service_role/g)).toHaveLength(2);
    });

    test('the release guard still refuses every refund-shaped status (regression pin)', () => {
        const sql = fs.readFileSync(path.join(trees[0], codMig), 'utf8');
        // The NOT IN guard is what excludes REFUND_INITIATED / REFUNDED /
        // PARTIALLY_REFUNDED / FAILED / PENDING from release. Its presence +
        // the IN-list is the complete admission contract.
        // (Pinned as active SQL — the header comment quotes the old gate as
        // prose, which is history, not behavior.)
        expect(sql).not.toMatch(/AND o\.payment_status = 'PAID'/); // the old single-rail gate is gone
    });
});

// ────────────────────────────────────────────────────────────────────────────
// Part 2 — Route-level pins: the P0-1 refund-after-payout guard
// ────────────────────────────────────────────────────────────────────────────

const PAID_ORDER = {
    id: ORDER_ID,
    payment_status: 'PAID',
    total_amount: 100000,
    razorpay_order_id: 'order_RZP999',
    customer_phone: null,
    customer_id: null,
};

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

function setupSupabase(opts: {
    order?: any;
    escrowRows?: any[];
    payoutRows?: any[];
}) {
    const orderSingle = { data: opts.order ?? PAID_ORDER, error: null };
    const chains: Record<string, any> = {
        orders: buildChain({ data: [{ id: ORDER_ID }], error: null }, orderSingle),
        escrow_ledger: buildChain({ data: opts.escrowRows ?? [], error: null }, { data: null, error: null }),
        payouts: buildChain({ data: opts.payoutRows ?? [], error: null }, { data: null, error: null }),
    };
    mockSupabase = {
        from: jest.fn().mockImplementation((table: string) => chains[table] ?? buildChain({ data: [], error: null }, { data: null, error: null })),
    };
    (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
    return chains;
}

const buildReq = (body: any = {}) =>
    new NextRequest(`http://localhost:3000/api/admin/orders/${ORDER_ID}/refund`, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { cookie: 'jayeone_admin_session=signed.value' },
    }) as any;

const routeCtx = () => ({ params: Promise.resolve({ id: ORDER_ID }) });

describe('POST /api/admin/orders/[id]/refund — WO-D P0-1 settlement guard', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (verifyAdminSession as jest.Mock).mockResolvedValue(true);
    });

    it('REFUSES (409) an order already released to payout — ESCROW_RELEASE exists', async () => {
        const chains = setupSupabase({
            escrowRows: [{ id: 'e-1', type: 'ESCROW_RELEASE' }],
        });
        const res = await POST(buildReq(), routeCtx());
        expect(res.status).toBe(409);
        const body = await res.json();
        expect(body.queued).toBe(false);
        expect(body.error).toContain('settled');

        // The claim is rolled back: PAID restored, REFUND_INITIATED cleared.
        expect(chains.orders.update).toHaveBeenCalledWith(
            expect.objectContaining({ payment_status: 'PAID' })
        );
        // And nothing was queued into the refund ledger.
        expect(chains.escrow_ledger.insert).not.toHaveBeenCalled();
    });

    it('REFUSES (409) when payouts rows exist WITHOUT an ESCROW_RELEASE audit row (pre-#32 manual era)', async () => {
        const chains = setupSupabase({
            escrowRows: [],
            payoutRows: [{ id: 'p-1' }],
        });
        const res = await POST(buildReq(), routeCtx());
        expect(res.status).toBe(409);
        expect(chains.escrow_ledger.insert).not.toHaveBeenCalled();
    });

    it('PROCEEDS for an unreleased PAID order — the guard does not over-block', async () => {
        const chains = setupSupabase({ escrowRows: [], payoutRows: [] });
        const res = await POST(buildReq(), routeCtx());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.queued).toBe(true);
        // The refund was queued at the full order amount (paise).
        expect(chains.escrow_ledger.insert).toHaveBeenCalledWith(
            expect.objectContaining({
                order_id: ORDER_ID,
                type: 'ESCROW_REFUND',
                amount: 100000,
            })
        );
    });

    it('still refuses non-PAID orders first (pre-existing eligibility, unchanged)', async () => {
        setupSupabase({ order: { ...PAID_ORDER, payment_status: 'COD_PAID' } });
        const res = await POST(buildReq(), routeCtx());
        // COD_PAID is refused BEFORE the claim: no gateway refund on the cash rail.
        expect(res.status).toBe(400);
    });
});

// ────────────────────────────────────────────────────────────────────────────
// Part 3 — Static pin: the refund route carries the guard (wiring proof)
// ────────────────────────────────────────────────────────────────────────────

describe('refund route wiring — the guard cannot be silently dropped', () => {
    test('the route checks ESCROW_RELEASE and payouts after the atomic claim', () => {
        const src = fs.readFileSync(
            path.join(REPO_ROOT, 'apps', 'os-gateway', 'src', 'app', 'api', 'admin', 'orders', '[id]', 'refund', 'route.ts'),
            'utf8'
        );
        expect(src).toMatch(/from\('escrow_ledger'\)/);
        expect(src).toMatch(/eq\('type', 'ESCROW_RELEASE'\)/);
        expect(src).toMatch(/from\('payouts'\)/);
        expect(src).toContain('WO-D P0-1');
        // The rollback restores the ORIGINAL status, not a hardcoded one.
        expect(src).toMatch(/update\(\{ payment_status: originalStatus \}\)/);
    });
});
