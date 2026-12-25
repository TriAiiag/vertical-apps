// =====================================================================
// WO-IC-001 FINAL (T4) — admin farmer-verification server lane tests.
// requireAdminSession, CSRF/origin check, validated fields, held
// denial, checked writes. Authority: #145/7196510756 (W5), #145/7198295045.
// =====================================================================

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'mocked-anon-key';

import { NextResponse } from "next/server";
import { POST as verificationPost } from "../../app/api/admin/farmers/[id]/verification/route";
import { getSupabaseServerAdmin } from "../../lib/supabase";
import { requireAdminSession } from "../../lib/security/route-guards";

jest.mock("../../lib/supabase", () => ({
    getSupabaseServerAdmin: jest.fn(),
}));
jest.mock("../../lib/security/route-guards", () => ({
    requireAdminSession: jest.fn(),
}));

const mockGetSupabaseServerAdmin = getSupabaseServerAdmin as jest.MockedFunction<typeof getSupabaseServerAdmin>;
const mockRequireAdminSession = requireAdminSession as jest.MockedFunction<typeof requireAdminSession>;

const FARMER_ID = "f01a0000-0000-0000-0000-000000000001";

function makeReq(body: any, opts?: { origin?: string; host?: string }): any {
    const headers = new Headers({ "content-type": "application/json" });
    if (opts?.origin) headers.set("origin", opts.origin);
    if (opts?.host) headers.set("host", opts.host);
    return {
        json: async () => body,
        headers,
        cookies: { get: () => undefined },
    };
}

function params(id = FARMER_ID) {
    return { params: Promise.resolve({ id }) };
}

async function call(body: any, opts?: { origin?: string; host?: string; id?: string }) {
    return verificationPost(makeReq(body, opts), params(opts?.id));
}

function primeFarmer(row: { id: string; provenance_class: string | null } | null, err?: string) {
    return (mockSupabase.maybeSingle as jest.Mock).mockResolvedValueOnce(
        err ? { data: null, error: { message: err } } : { data: row, error: null }
    );
}

let mockSupabase: any;

describe("WO-IC-001 admin verification route", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockRequireAdminSession.mockResolvedValue(null); // authorized by default
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn(),
            maybeSingle: jest.fn(),
            update: jest.fn().mockReturnThis(),
        };
        mockGetSupabaseServerAdmin.mockReturnValue(mockSupabase);
    });

    it("401 when requireAdminSession denies (no browser client can ever reach the lane)", async () => {
        mockRequireAdminSession.mockResolvedValueOnce(
            NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 })
        );
        const res = await call({ action: "submit", agristack_id: "" });
        expect(res.status).toBe(401);
        expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it("403 on cross-origin mutation (CSRF/origin fence for cookie auth)", async () => {
        const res = await call({ action: "submit" }, { origin: "https://evil.example", host: "gateway.example" });
        expect(res.status).toBe(403);
        expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it("400 on a malformed farmer id", async () => {
        const res = await call({ action: "submit" }, { id: "not-a-uuid" });
        expect(res.status).toBe(400);
    });

    it("400 on an invalid action payload (zod fail-closed)", async () => {
        const res = await call({ action: "referral", referral_code_used: "x" }); // too short
        expect(res.status).toBe(400);
        expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it("400 on an http (non-https) passbook url", async () => {
        const res = await call({ action: "passbook", passbook_url: "http://cdn.example/p.png" });
        expect(res.status).toBe(400);
    });

    it("400 on geofence waypoints below the 4-point minimum", async () => {
        const res = await call({
            action: "geofence",
            waypoints: [
                { lat: 14.6, lng: 77.6, timestamp: 1 },
                { lat: 14.7, lng: 77.6, timestamp: 2 },
            ],
        });
        expect(res.status).toBe(400);
    });

    it("409 on a HELD farmer row — no held exceptions over HTTP, zero writes", async () => {
        primeFarmer({ id: FARMER_ID, provenance_class: null });
        const res = await call({ action: "submit", agristack_id: "IN-AP-14-001" });
        expect(res.status).toBe(409);
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("409 on a synthetic-provenance row", async () => {
        primeFarmer({ id: FARMER_ID, provenance_class: "synthetic" });
        const res = await call({ action: "referral", referral_code_used: "REF-123" });
        expect(res.status).toBe(409);
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("404 when the farmer row does not exist", async () => {
        primeFarmer(null);
        const res = await call({ action: "referral", referral_code_used: "REF-123" });
        expect(res.status).toBe(404);
    });

    it("500 when the pre-read fails (named failure, never absence)", async () => {
        primeFarmer(null, "connection reset");
        const res = await call({ action: "referral", referral_code_used: "REF-123" });
        expect(res.status).toBe(500);
    });

    it("submit writes kyf_status=pending_review with a SERVER-side submitted_at on a non-held row", async () => {
        primeFarmer({ id: FARMER_ID, provenance_class: "post_containment_auth" });
        mockSupabase.update.mockImplementationOnce(() => ({
            eq: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValueOnce({ data: { id: FARMER_ID }, error: null }),
        } as any));

        const before = Date.now();
        const res = await call({ action: "submit", agristack_id: "IN-AP-14-001" });
        expect(res.status).toBe(200);

        const payload = mockSupabase.update.mock.calls[0][0];
        expect(payload.kyf_status).toBe("pending_review");
        expect(payload.agristack_id).toBe("IN-AP-14-001");
        expect(new Date(payload.submitted_at).getTime()).toBeGreaterThanOrEqual(before);
    });

    it("geofence write passes validated waypoints through on a non-held row", async () => {
        primeFarmer({ id: FARMER_ID, provenance_class: "verified_real" });
        mockSupabase.update.mockImplementationOnce(() => ({
            eq: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValueOnce({ data: { id: FARMER_ID }, error: null }),
        } as any));

        const waypoints = Array.from({ length: 5 }, (_, i) => ({
            lat: 14.6 + i / 1000,
            lng: 77.6,
            timestamp: 1000 + i,
        }));
        const res = await call({ action: "geofence", waypoints });
        expect(res.status).toBe(200);
        const payload = mockSupabase.update.mock.calls[0][0];
        expect(payload.geofence_waypoints).toHaveLength(5);
        expect(payload.geofence_set_at).toBeDefined();
    });

    it("T-C5: zero affected rows on the final update is a named 500", async () => {
        primeFarmer({ id: FARMER_ID, provenance_class: "verified_real" });
        mockSupabase.update.mockImplementationOnce(() => ({
            eq: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValueOnce({ data: null, error: null }),
        } as any));

        const res = await call({ action: "referral", referral_code_used: "REF-123" });
        expect(res.status).toBe(500);
    });
});
