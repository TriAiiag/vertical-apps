// =====================================================================
// WO-IC-001 FINAL (T4) — onboard lane containment tests.
// T-C1 (legacy formats, no legacy bind), T-C1-RACE (app lane of the
// 23505/409 contract), idempotent grant (J2), checked writes.
// Authority: #145/7196510756 (W5), #145/7198295045.
// =====================================================================

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'mocked-anon-key';

import { POST as onboard } from "../../app/api/onboard/route";
import { getSupabaseServerAdmin } from "../../lib/supabase";
import { requireUserSession } from "../../lib/security/route-guards";

jest.mock("../../lib/supabase", () => ({
    getSupabaseServerAdmin: jest.fn(),
}));
jest.mock("next/headers", () => ({
    headers: jest.fn(async () => new Headers()),
}));
jest.mock("../../lib/security/route-guards", () => ({
    requireUserSession: jest.fn(),
}));
jest.mock("../../lib/security/cluster-context", () => ({
    getClusterContext: jest.fn(async () => ({ id: "cluster_1" })),
}));
jest.mock("../../lib/security/rate-limit", () => ({
    checkRateLimit: jest.fn(async () => false),
}));

const mockGetSupabaseServerAdmin = getSupabaseServerAdmin as jest.MockedFunction<typeof getSupabaseServerAdmin>;
const mockRequireUserSession = requireUserSession as jest.MockedFunction<typeof requireUserSession>;

const VALID_BODY = {
    name: "Test Farmer",
    phone: "+919876543210",
    consent_given: true,
    consent_text_version: "privacy_policy_v1.0",
    date_of_birth: "1990-01-15",
};

function createMockRequest(body: any): any {
    return {
        json: async () => body,
        headers: new Headers({ "content-type": "application/json" }),
    };
}

describe("WO-IC-001 onboard containment", () => {
    let mockSupabase: any;

    beforeEach(() => {
        jest.clearAllMocks();
        mockRequireUserSession.mockResolvedValue({
            user: { id: "user_1", phone: "+919876543210" },
        } as any);

        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            or: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            not: jest.fn().mockReturnThis(),
            lt: jest.fn().mockReturnThis(),
            single: jest.fn(),
            maybeSingle: jest.fn(),
            insert: jest.fn().mockResolvedValue({ error: null }),
            update: jest.fn().mockReturnThis(),
            upsert: jest.fn().mockReturnThis(),
            rpc: jest.fn().mockResolvedValue({ data: { granted: true }, error: null }),
        };
        mockGetSupabaseServerAdmin.mockReturnValue(mockSupabase);
    });

    it("T-C1: rejects an invalid/ambiguous phone format 400 before any write", async () => {
        const res = await onboard(createMockRequest({ ...VALID_BODY, phone: "+1 234 567 8901" }));
        expect(res.status).toBe(400);
        expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it("W3: canonicalizes legacy Indian formats on the write path", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: null }); // no existing farmer
        mockSupabase.upsert.mockImplementationOnce(() => ({
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValue({ data: { id: "user_1" }, error: null }),
        } as any));

        const res = await onboard(createMockRequest({ ...VALID_BODY, phone: "0987-654-3210" }));
        expect(res.status).toBe(200);

        const upsertCall = mockSupabase.upsert.mock.calls[0];
        expect(upsertCall[0].phone).toBe("+919876543210");
    });

    it("W5: new-farmer insert carries NO prefilled provenance/verification/trust/turnover metadata (the DB trigger stamps it)", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
        mockSupabase.upsert.mockImplementationOnce(() => ({
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValue({ data: { id: "user_1" }, error: null }),
        } as any));

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(200);

        const payload = mockSupabase.upsert.mock.calls[0][0];
        for (const forbidden of [
            "provenance_class",
            "isolated_at",
            "provenance_note_ref",
            "is_verified",
            "trust_score",
            "cumulative_turnover",
        ]) {
            expect(payload).not.toHaveProperty(forbidden);
        }
    });

    it("W5/J2: calls the idempotent grant RPC after a successful new-farmer insert", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
        mockSupabase.upsert.mockImplementationOnce(() => ({
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValue({ data: { id: "user_1" }, error: null }),
        } as any));

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(200);

        expect(mockSupabase.rpc).toHaveBeenCalledWith("grant_farmer_role", {
            p_auth_uid: "user_1",
        });
        const data = await res.json();
        expect(data.role_pending_classification).toBe(false);
    });

    it("W5: NO LEGACY BIND — an unbound legacy row is refused 409 and never updated", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({
            data: { id: "legacy_row_1", user_id: null, phone: "9876543210" },
            error: null,
        });

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(409);

        // The legacy row was never bound (no farmers update of user_id).
        expect(mockSupabase.update).not.toHaveBeenCalled();
        expect(mockSupabase.upsert).not.toHaveBeenCalled();
    });

    it("S-5: an existing row owned by ANOTHER user is refused 403", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({
            data: { id: "other_row", user_id: "user_2", phone: "+919876543210" },
            error: null,
        });

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(403);
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("W5: trusted re-entry re-logs consent and calls the idempotent grant without touching the farmer row", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({
            data: { id: "own_row", user_id: "user_1", phone: "+919876543210" },
            error: null,
        });

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(200);

        const data = await res.json();
        expect(data.farmer_id).toBe("own_row");
        // Consent audit trail preserved.
        expect(mockSupabase.from).toHaveBeenCalledWith("consent_log");
        // Idempotent grant attempted; no silent skip.
        expect(mockSupabase.rpc).toHaveBeenCalledWith("grant_farmer_role", {
            p_auth_uid: "user_1",
        });
        // The farmer row itself is never re-written on re-entry.
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("W5: a held mapping on re-entry is surfaced explicitly (role_pending_classification), never silent", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({
            data: { id: "own_row", user_id: "user_1", phone: "+919876543210" },
            error: null,
        });
        mockSupabase.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: "grant_farmer_role: farmer row own_row provenance is held/unclassified (NULL) — promotion denied" },
        });

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.role_pending_classification).toBe(true);
    });

    it("T-C1-RACE (app lane): 23505 from the normalized-phone index arbiter surfaces as 409 manual review", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
        mockSupabase.upsert.mockImplementationOnce(() => ({
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValue({
                data: null,
                error: { code: "23505", message: 'duplicate key value violates unique constraint "idx_farmers_normalized_phone"' },
            }),
        } as any));

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(409);
        const data = await res.json();
        expect(data.error).toMatch(/already registered|manual review/i);
        // And no grant was attempted for a row that does not exist.
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it("W3: multiple distinct normalized matches (PGRST116) are a 409 named failure, never absence", async () => {
        mockSupabase.maybeSingle.mockResolvedValueOnce({
            data: null,
            error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" },
        });

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(409);
        expect(mockSupabase.upsert).not.toHaveBeenCalled();
    });

    it("consent gate still fails closed (regression guard)", async () => {
        const res = await onboard(createMockRequest({ ...VALID_BODY, consent_given: false }));
        expect(res.status).toBe(403);
        expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it("session phone must match the requested phone (no cross-identity onboarding)", async () => {
        mockRequireUserSession.mockResolvedValueOnce({
            user: { id: "user_1", phone: "+919999999999" },
        } as any);

        const res = await onboard(createMockRequest(VALID_BODY));
        expect(res.status).toBe(403);
        expect(mockSupabase.from).not.toHaveBeenCalled();
    });
});
