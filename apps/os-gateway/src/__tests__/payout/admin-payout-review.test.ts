/**
 * Admin payout review — D-2 human gate pins (issue #32).
 *
 * Route-level unit tests for api/admin/payouts/[id]/review: the admin
 * session guard, the approve/reject transition payloads, and the
 * transition-guard (409) semantics mirrored from the admin refund route.
 */

import { NextRequest } from "next/server";

jest.mock("@/lib/supabase");
jest.mock("@/lib/security/route-guards", () => ({
    verifyAdminSession: jest.fn(),
}));

import { POST } from "../../app/api/admin/payouts/[id]/review/route";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";

const PAYOUT_ID = "11111111-1111-1111-1111-111111111111";

let mockSupabase: any;
let singleResult: { data: any; error: any };
let chainResult: { data: any; error: any };
// WO-E F-01 (r234): approve now performs TWO terminal reads — the payout
// row, then the farmer's payout_kyc_status (use-time KYC gate). Sequential
// queue so each read can be scripted independently.
let singleQueue: Array<{ data: any; error: any }> = [];

const buildReq = (body: any, withCookie = true) => {
    return new NextRequest(`http://localhost:3000/api/admin/payouts/${PAYOUT_ID}/review`, {
        method: "POST",
        body: JSON.stringify(body),
        ...(withCookie ? { headers: { cookie: "jayeone_admin_session=signed.value" } } : {}),
    }) as any;
};

const routeCtx = (id = PAYOUT_ID) => ({ params: Promise.resolve({ id }) });

describe("POST /api/admin/payouts/[id]/review (D-2 human gate)", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (verifyAdminSession as jest.Mock).mockResolvedValue(true);

        // Chainable mock where terminal awaits resolve via then():
        //  - the read path ends in .single() → singleResult (or the queue)
        //  - the update path ends in .select(...) on the chain → chainResult
        singleResult = { data: null, error: { message: "not found" } };
        chainResult = { data: [], error: null };
        singleQueue = [];
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            update: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn().mockImplementation(() =>
                Promise.resolve(singleQueue.length ? singleQueue.shift()! : singleResult)
            ),
            then: jest.fn().mockImplementation((resolve: (v: any) => void) => resolve(chainResult)),
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
    });

    it("returns 401 when the admin session is missing/invalid", async () => {
        (verifyAdminSession as jest.Mock).mockResolvedValue(false);
        const res = await POST(buildReq({ action: "approve" }), routeCtx());
        expect(res.status).toBe(401);
    });

    it("returns 400 for a malformed payout id (never reaches the DB)", async () => {
        const res = await POST(buildReq({ action: "approve" }), routeCtx("not-a-uuid"));
        expect(res.status).toBe(400);
        expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it("returns 400 for an unknown action", async () => {
        const res = await POST(buildReq({ action: "explode" }), routeCtx());
        expect(res.status).toBe(400);
    });

    it("returns 404 when the payout does not exist", async () => {
        singleResult = { data: null, error: { message: "not found" } };
        const res = await POST(buildReq({ action: "approve" }), routeCtx());
        expect(res.status).toBe(404);
    });

    it("returns a NAMED 409 when the payout is not HELD_FOR_REVIEW", async () => {
        singleResult = { data: { id: PAYOUT_ID, status: "PENDING" }, error: null };
        const res = await POST(buildReq({ action: "approve" }), routeCtx());
        expect(res.status).toBe(409);
        const body = await res.json();
        expect(body.error).toContain("PENDING");
    });

    it("approve: HELD_FOR_REVIEW -> PENDING, transition-guarded on the old status", async () => {
        singleQueue = [
            { data: { id: PAYOUT_ID, status: "HELD_FOR_REVIEW", amount: 6700, farmer_id: "f-1" }, error: null },
            { data: { payout_kyc_status: "VERIFIED" }, error: null },
        ];
        chainResult = { data: [{ id: PAYOUT_ID, status: "PENDING" }], error: null };

        const res = await POST(buildReq({ action: "approve" }), routeCtx());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.new_status).toBe("PENDING");

        // The write is conditioned on the HELD_FOR_REVIEW guard — never a
        // blind update (admin refund route pattern).
        expect(mockSupabase.update).toHaveBeenCalledWith(
            expect.objectContaining({ status: "PENDING", error_message: null })
        );
        expect(mockSupabase.eq).toHaveBeenLastCalledWith("status", "HELD_FOR_REVIEW");
    });

    it("approve: REFUSES (403) while the farmer payout KYC is unverified (WO-E F-01)", async () => {
        singleQueue = [
            { data: { id: PAYOUT_ID, status: "HELD_FOR_REVIEW", amount: 6700, farmer_id: "f-1" }, error: null },
            { data: { payout_kyc_status: "UNVERIFIED" }, error: null },
        ];

        const res = await POST(buildReq({ action: "approve" }), routeCtx());
        expect(res.status).toBe(403);
        const body = await res.json();
        expect(body.error).toContain("KYC");
        // No money moved: the transition update never fired.
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("reject: HELD_FOR_REVIEW -> FAILED with the admin note in error_message", async () => {
        singleResult = { data: { id: PAYOUT_ID, status: "HELD_FOR_REVIEW", amount: 6700 }, error: null };
        chainResult = { data: [{ id: PAYOUT_ID, status: "FAILED" }], error: null };

        const res = await POST(buildReq({ action: "reject", note: "Quality dispute upheld" }), routeCtx());
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.new_status).toBe("FAILED");

        expect(mockSupabase.update).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "FAILED",
                error_message: "Rejected by admin review: Quality dispute upheld",
            })
        );
    });

    it("reject without a note still records a terminal reason", async () => {
        singleResult = { data: { id: PAYOUT_ID, status: "HELD_FOR_REVIEW" }, error: null };
        chainResult = { data: [{ id: PAYOUT_ID, status: "FAILED" }], error: null };

        const res = await POST(buildReq({ action: "reject" }), routeCtx());
        expect(res.status).toBe(200);
        expect(mockSupabase.update).toHaveBeenCalledWith(
            expect.objectContaining({ error_message: "Rejected by admin review" })
        );
    });

    it("returns 409 when the status changes concurrently (guarded update matched nothing)", async () => {
        singleQueue = [
            { data: { id: PAYOUT_ID, status: "HELD_FOR_REVIEW", farmer_id: "f-1" }, error: null },
            { data: { payout_kyc_status: "VERIFIED" }, error: null },
        ];
        chainResult = { data: [], error: null }; // empty = guarded no-op

        const res = await POST(buildReq({ action: "approve" }), routeCtx());
        expect(res.status).toBe(409);
        const body = await res.json();
        expect(body.error).toContain("concurrently");
    });
});
