// =====================================================================
// WO-IC-001 FINAL (T4) — payout lanes: surrogate resolution, held
// denial, checked writes (T-C5 app-side), named failures.
// Authority: #145/7196510756 (W5), #145/7198295045.
// =====================================================================

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'mocked-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'mocked-service-key';

// The auth wrapper is exercised in with-auth-dual-role.test.ts; here it
// is bypassed with a fixed farmer session so the lane logic is isolated.
jest.mock("../../lib/security/with-auth", () => ({
    withFarmerAuth: (handler: any) => async (req: any, ctx?: any) =>
        handler(
            { userId: "user_1", user: { id: "user_1" }, role: "farmer" },
            req,
            ctx
        ),
}));
jest.mock("../../lib/supabase", () => ({
    getSupabaseServerAdmin: jest.fn(),
}));
jest.mock("../../lib/security/rate-limit", () => ({
    checkRateLimit: jest.fn(async () => false),
}));
jest.mock("../../lib/integrations/whatsapp", () => ({
    sendWhatsAppAlert: jest.fn(async () => {}),
}));
jest.mock("../../lib/sentry/error-monitor", () => ({
    withErrorMonitoring: (fn: any) => fn,
}));

// field-crypto pulls @noble/hashes ESM internals that jest's CJS runtime
// cannot load; the lane tests never exercise real crypto, so stub it.
jest.mock("../../lib/security/field-crypto", () => ({
    BankAccountCrypto: {
        encrypt: jest.fn((v: string) => `enc:${v}`),
        mask: jest.fn(() => "****"),
    },
    IfscCrypto: {
        encrypt: jest.fn((v: string) => `enc:${v}`),
        mask: jest.fn(() => "****"),
    },
}));

import { GET as payoutGet, POST as payoutPost } from "../../app/api/farmer/payout-setup/route";
import { GET as activateUpi } from "../../app/api/cron/activate-payout-upi/route";
import { getSupabaseServerAdmin } from "../../lib/supabase";
import { requireCronSecret } from "../../lib/security/route-guards";
import { withCronLock } from "../../lib/cron/with-cron-lock";

jest.mock("../../lib/security/route-guards", () => ({
    requireCronSecret: jest.fn(async () => null),
}));
jest.mock("../../lib/cron/with-cron-lock", () => ({
    withCronLock: (_name: string, _ttl: number, fn: any) => fn(),
}));

const mockGetSupabaseServerAdmin = getSupabaseServerAdmin as jest.MockedFunction<typeof getSupabaseServerAdmin>;

function req(body?: any): any {
    return {
        json: async () => body ?? {},
        headers: new Headers({ "content-type": "application/json" }),
    };
}

describe("WO-IC-001 payout-setup lane", () => {
    let mockSupabase: any;

    beforeEach(() => {
        jest.clearAllMocks();
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            not: jest.fn().mockReturnThis(),
            lt: jest.fn().mockReturnThis(),
            single: jest.fn(),
            maybeSingle: jest.fn(),
            update: jest.fn().mockReturnThis(),
        };
        mockGetSupabaseServerAdmin.mockReturnValue(mockSupabase);
    });

    function primeSurrogate(row: { id: string; provenance_class: string | null; kyc_status?: string; phone?: string } | { err: string } | null) {
        if (row && 'err' in row) {
            mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: { message: row.err } });
        } else {
            mockSupabase.maybeSingle.mockResolvedValueOnce({ data: row, error: null });
        }
    }

    it("W5: resolves the surrogate by user_id — a mapping row with an id DIFFERENT from the auth uid is used", async () => {
        primeSurrogate({ id: "farmer_row_9", provenance_class: "post_containment_auth", phone: "+919876543210" });
        // Second read (display fields) by the resolved id.
        mockSupabase.single.mockResolvedValueOnce({
            data: {
                id: "farmer_row_9",
                payout_upi_id: "x@upi",
                bank_ifsc_encrypted: null,
                bank_ifsc_code: null,
                payout_kyc_status: "VERIFIED",
                payout_upi_pending: null,
                payout_upi_change_requested_at: null,
            },
            error: null,
        });

        const res = await payoutGet(req());
        expect(res.status).toBe(200);
        // The surrogate lookup queried by user_id...
        expect(mockSupabase.eq).toHaveBeenNthCalledWith(1, "user_id", "user_1");
        // ...and the display read used the SURROGATE id, never the raw uid.
        expect(mockSupabase.eq).toHaveBeenNthCalledWith(2, "id", "farmer_row_9");
    });

    it("W5: HELD surrogate (provenance NULL) is denied 403 with zero writes", async () => {
        primeSurrogate({ id: "held_row", provenance_class: null, phone: "+919876543210" });
        const res = await payoutGet(req());
        expect(res.status).toBe(403);
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("W5: synthetic provenance is denied 403", async () => {
        primeSurrogate({ id: "synthetic_row", provenance_class: "synthetic" });
        const res = await payoutPost(req({ payout_upi_id: "x@upi" }));
        expect(res.status).toBe(403);
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("W5: no mapped farmer row → 404", async () => {
        primeSurrogate(null);
        const res = await payoutGet(req());
        expect(res.status).toBe(404);
    });

    it("T-C5: a surrogate lookup failure is a named 500, never absence", async () => {
        primeSurrogate({ err: "connection reset" });
        const res = await payoutGet(req());
        expect(res.status).toBe(500);
    });

    it("T-C5: POST zero-affected-row update is a named 500 failure, never a silent 200", async () => {
        primeSurrogate({ id: "farmer_row_9", provenance_class: "post_containment_auth", kyc_status: "verified", phone: "+919876543210" });
        mockSupabase.update.mockImplementationOnce(() => ({
            eq: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValueOnce({ data: null, error: { message: "zero rows", code: "PGRST116" } }),
        } as any));

        const res = await payoutPost(req({ payout_upi_id: "x@upi" }));
        expect(res.status).toBe(500);
    });

    it("T-C5: successful POST stages the UPI change on the SURROGATE row", async () => {
        primeSurrogate({ id: "farmer_row_9", provenance_class: "verified_real", kyc_status: "verified", phone: "+919876543210" });
        const updateEq = jest.fn().mockReturnThis();
        mockSupabase.update.mockImplementationOnce(() => ({
            eq: updateEq,
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValueOnce({
                data: {
                    id: "farmer_row_9",
                    payout_upi_id: "old@upi",
                    payout_kyc_status: "VERIFIED",
                    payout_upi_pending: "x@upi",
                    payout_upi_change_requested_at: "2026-11-27T00:00:00Z",
                },
                error: null,
            }),
        } as any));

        const res = await payoutPost(req({ payout_upi_id: "x@upi" }));
        expect(res.status).toBe(200);
        // The write targeted the SURROGATE row id, never the raw auth uid.
        expect(updateEq).toHaveBeenCalledWith("id", "farmer_row_9");
        const payload = mockSupabase.update.mock.calls[0][0];
        expect(payload.payout_upi_pending).toBe("x@upi");
    });
});

describe("WO-IC-001 cron activate-payout-upi lane", () => {
    let mockSupabase: any;

    beforeEach(() => {
        jest.clearAllMocks();
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            not: jest.fn().mockReturnThis(),
            lt: jest.fn().mockReturnThis(),
            single: jest.fn(),
            maybeSingle: jest.fn(),
            update: jest.fn().mockReturnThis(),
        };
        mockGetSupabaseServerAdmin.mockReturnValue(mockSupabase);
        (requireCronSecret as jest.Mock).mockResolvedValue(null);
    });

    function primeReady(rows: Array<{ id: string; payout_upi_pending: string; provenance_class: string | null }>) {
        // The list query chain: .not().lt() resolves the array.
        mockSupabase.not.mockImplementationOnce(() => ({
            lt: jest.fn().mockResolvedValueOnce({ data: rows, error: null }),
        } as any));
    }

    it("T-C5: held farmers are REFUSED (not activated) and reported by id", async () => {
        primeReady([
            { id: "held_1", payout_upi_pending: "a@upi", provenance_class: null },
            { id: "held_2", payout_upi_pending: "b@upi", provenance_class: "synthetic" },
        ]);

        const res = await activateUpi(req());
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.activated).toBe(0);
        expect(data.held_refusals).toEqual(["held_1", "held_2"]);
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("T-C5: update errors are named per-farmer failures and never counted", async () => {
        primeReady([{ id: "ok_1", payout_upi_pending: "a@upi", provenance_class: "verified_real" }]);
        mockSupabase.update.mockImplementationOnce(() => ({
            eq: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValueOnce({ data: null, error: { message: "rls blocked" } }),
        } as any));

        const res = await activateUpi(req());
        const data = await res.json();
        expect(data.activated).toBe(0);
        expect(data.failures).toEqual([{ id: "ok_1", reason: "rls blocked" }]);
    });

    it("T-C5: zero affected rows is a named failure ('zero rows affected'), never a silent success", async () => {
        primeReady([{ id: "ok_1", payout_upi_pending: "a@upi", provenance_class: "post_containment_auth" }]);
        mockSupabase.update.mockImplementationOnce(() => ({
            eq: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValueOnce({ data: null, error: null }),
        } as any));

        const res = await activateUpi(req());
        const data = await res.json();
        expect(data.activated).toBe(0);
        expect(data.failures).toEqual([{ id: "ok_1", reason: "zero rows affected" }]);
    });

    it("T-C5: a non-held farmer with a checked successful update is counted exactly once", async () => {
        primeReady([{ id: "ok_1", payout_upi_pending: "a@upi", provenance_class: "verified_real" }]);
        mockSupabase.update.mockImplementationOnce(() => ({
            eq: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValueOnce({ data: { id: "ok_1" }, error: null }),
        } as any));

        const res = await activateUpi(req());
        const data = await res.json();
        expect(data.activated).toBe(1);
        expect(data.held_refusals).toEqual([]);
        expect(data.failures).toEqual([]);
    });

    it("T-C5: a read failure is a named 500, never 'no pending updates'", async () => {
        mockSupabase.not.mockImplementationOnce(() => ({
            lt: jest.fn().mockResolvedValueOnce({ data: null, error: { message: "connection refused" } }),
        } as any));

        const res = await activateUpi(req());
        expect(res.status).toBe(500);
    });
});
