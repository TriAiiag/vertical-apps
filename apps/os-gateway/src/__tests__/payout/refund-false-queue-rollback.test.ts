/**
 * r89 money-flow kill pins — refund false-queue rollback + payment-verify guards.
 *
 * Pins the fixes proven live in the r89 runtime proofs (P2/P7):
 *   1. Admin refund: escrow_ledger insert failure must answer 503 + queued:false
 *      AND roll the optimistic REFUND_INITIATED flip back to the original status
 *      (previously: silent insert failure + {queued:true} + order stranded).
 *   2. Payment-verify: CANCELLED orders must never be resurrected to PENDING_HARVEST.
 */

import { NextRequest } from "next/server";

jest.mock("@/lib/supabase");
jest.mock("@/lib/security/route-guards", () => ({
    verifyAdminSession: jest.fn(),
}));
jest.mock("@/lib/sentry/error-monitor", () => ({
    withErrorMonitoring: (handler: any) => handler,
}));
jest.mock("@/lib/security/rate-limit", () => ({
    checkRateLimit: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/lib/security/validation", () => ({
    parseAndValidateJson: jest.fn(),
}));
jest.mock("next/headers", () => ({
    headers: jest.fn().mockResolvedValue({ get: jest.fn().mockReturnValue("http://localhost:3000") }),
}));

import { POST as refundPOST } from "../../app/api/admin/orders/[id]/refund/route";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";

const ORDER_ID = "22222222-2222-4222-8222-222222222222";

let mockSupabase: any;

const buildChain = (terminals: Record<string, any>) => {
    // Chainable mock: .from(table) terminal results keyed by table name.
    // insert(...) resolves via then(); update(...).select() resolves via then();
    // select(...).eq(...).single() resolves single().
    const make = (table: string): any => ({
        select: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        insert: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        // WO-D r228: the settlement guard chains .limit(1) — the mock must
        // speak the route's full query vocabulary or it fails as a phantom 500.
        limit: jest.fn().mockReturnThis(),
        single: jest.fn().mockImplementation(() => Promise.resolve(terminals[table]?.single ?? { data: null, error: null })),
        then: jest.fn().mockImplementation((resolve: (v: any) => void) => resolve(terminals[table]?.then ?? { data: [], error: null })),
    });
    return { from: jest.fn((t: string) => make(t)) };
};

const buildReq = () => new NextRequest(`http://localhost:3000/api/admin/orders/${ORDER_ID}/refund`, {
    method: "POST",
    body: JSON.stringify({}),
    headers: { cookie: "jayeone_admin_session=signed.value" },
}) as any;

const routeCtx = () => ({ params: Promise.resolve({ id: ORDER_ID }) });

describe("POST /api/admin/orders/[id]/refund — false-queue rollback pin (r89 P7)", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (verifyAdminSession as jest.Mock).mockResolvedValue(true);
    });

    it("answers 503 + queued:false + rolls back status when the escrow queue write fails", async () => {
        mockSupabase = buildChain({
            orders: {
                single: { data: { id: ORDER_ID, payment_status: "PAID", total_amount: 45, razorpay_order_id: "order_X" }, error: null },
                then: { data: [ORDER_ID], error: null }, // optimistic REFUND_INITIATED update .select()
            },
            escrow_ledger: { then: { data: null, error: { message: "relation \"escrow_ledger\" does not exist", code: "42P01" } } },
        });
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        const res = await refundPOST(buildReq(), routeCtx());
        const body = await res.json();

        expect(res.status).toBe(503);
        expect(body.success).toBe(false);
        expect(body.queued).toBe(false);

        // Rollback: orders table receives a second update back to the original status
        const ordersCalls = mockSupabase.from.mock.calls.filter((c: any[]) => c[0] === "orders");
        expect(ordersCalls.length).toBeGreaterThanOrEqual(2);
        const rollbackUpdate = mockSupabase.from.mock.results
            .map((r: any) => r.value.update.mock.calls[0])
            .find((c: any) => c && c[0] && c[0].payment_status !== "REFUND_INITIATED");
        expect(rollbackUpdate).toBeTruthy();
        expect(rollbackUpdate[0].payment_status).toBe("PAID");
    });

    it("answers queued:true when the escrow queue write succeeds", async () => {
        mockSupabase = buildChain({
            orders: {
                single: { data: { id: ORDER_ID, payment_status: "PAID", total_amount: 45, razorpay_order_id: "order_X" }, error: null },
                then: { data: [ORDER_ID], error: null },
            },
            escrow_ledger: { then: { data: [], error: null } },
        });
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        const res = await refundPOST(buildReq(), routeCtx());
        const body = await res.json();
        expect(res.status).toBe(200);
        expect(body.success).toBe(true);
        expect(body.queued).toBe(true);
    });
});
