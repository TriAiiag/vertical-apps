// =====================================================================
// WO-IC-001 FINAL (T4) — dual capability + provenance containment in
// with-auth.ts (the non-shared guard file; route-guards.ts is the Codex
// #187 shared file and is deliberately untouched by this WO).
// Binding owner ruling: buyer lanes admit customer|farmer; seller lanes
// stay farmer-only + non-held provenance. Authority: #145/7196510756,
// #145/7198295045.
// =====================================================================

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'mocked-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'mocked-service-key';

import {
  withCustomerAuth,
  withFarmerAuth,
  AuthenticatedSession,
} from "../../lib/security/with-auth";

jest.mock("@supabase/supabase-js", () => ({
    createClient: jest.fn(),
}));

import { createClient } from "@supabase/supabase-js";
const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>;

function mockRequest(): Request {
    return new Request("https://gateway.example/api/x", {
        method: "GET",
        headers: { authorization: "Bearer token_1" },
    });
}

// ONE stable mock instance for the whole file: the lazy anon client in
// with-auth.ts caches createClient's return value at the module level,
// so per-test recreation would orphan the cached instance.
const mockSupabase: any = {
    auth: { getUser: jest.fn() },
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    single: jest.fn(),
    maybeSingle: jest.fn(),
};

describe("WO-IC-001 with-auth dual capability + provenance", () => {
    const authedUser = { id: "user_1" };

    beforeEach(() => {
        jest.clearAllMocks();
        mockCreateClient.mockReturnValue(mockSupabase as any);
    });

    function primeProfile(role: string | null) {
        mockSupabase.single.mockResolvedValueOnce({
            data: role === null ? null : { role },
            error: null,
        });
    }

    function primeFarmerMapping(row: { id: string; provenance_class: string | null } | null) {
        mockSupabase.maybeSingle.mockResolvedValueOnce({ data: row, error: null });
    }

    function primeTokenUser(user = authedUser) {
        mockSupabase.auth.getUser.mockResolvedValueOnce({
            data: { user },
            error: null,
        });
    }

    describe("buyer lane: withCustomerAuth (customer OR farmer)", () => {
        it("admits a customer (positive)", async () => {
            primeTokenUser();
            primeProfile("customer");
            const handler = jest.fn(async () => new Response("ok"));
            const wrapped = withCustomerAuth(handler as any);
            const res = await wrapped(mockRequest() as any);
            expect(res.status ?? 200).toBe(200);
            expect(handler).toHaveBeenCalledTimes(1);
            expect((handler.mock.calls[0][0] as AuthenticatedSession).role).toBe("customer");
        });

        it("admits a farmer (farmer is a superset of buyer — promotion must not revoke buying)", async () => {
            primeTokenUser();
            primeProfile("farmer");
            const handler = jest.fn(async () => new Response("ok"));
            const res = await withCustomerAuth(handler as any)(mockRequest() as any);
            expect(await res.text()).toBe("ok");
            // The resolved role is REAL — never relabeled farmer as customer.
            expect((handler.mock.calls[0][0] as AuthenticatedSession).role).toBe("farmer");
        });

        it("denies admin on the buyer lane (no automatic buyer access)", async () => {
            primeTokenUser();
            primeProfile("admin");
            const handler = jest.fn(async () => new Response("ok"));
            const res = await withCustomerAuth(handler as any)(mockRequest() as any);
            expect(res.status).toBe(403);
            expect(handler).not.toHaveBeenCalled();
        });

        it("denies reviewer / unknown roles and missing profiles (fail closed)", async () => {
            for (const role of ["reviewer", "unknown" as any, null]) {
                jest.clearAllMocks();
                mockCreateClient.mockReturnValue(mockSupabase as any);
                primeTokenUser();
                primeProfile(role);
                const handler = jest.fn(async () => new Response("ok"));
                const res = await withCustomerAuth(handler as any)(mockRequest() as any);
                expect(res.status).toBe(403);
                expect(handler).not.toHaveBeenCalled();
            }
        });

        it("denies a missing/invalid bearer token (401)", async () => {
            mockSupabase.auth.getUser.mockResolvedValueOnce({
                data: { user: null },
                error: { message: "bad token" },
            });
            const res = await withCustomerAuth(jest.fn() as any)(mockRequest() as any);
            expect(res.status).toBe(401);
        });
    });

    describe("seller lane: withFarmerAuth (farmer ONLY + non-held provenance)", () => {
        it("admits a farmer with a post_containment_auth mapping (positive)", async () => {
            primeTokenUser();
            primeProfile("farmer");
            primeFarmerMapping({ id: "farmer_row_1", provenance_class: "post_containment_auth" });
            const handler = jest.fn(async () => new Response("ok"));
            const res = await withFarmerAuth(handler as any)(mockRequest() as any);
            expect(await res.text()).toBe("ok");
            expect((handler.mock.calls[0][0] as AuthenticatedSession).role).toBe("farmer");
        });

        it("admits a farmer with a verified_real mapping (positive)", async () => {
            primeTokenUser();
            primeProfile("farmer");
            primeFarmerMapping({ id: "farmer_row_2", provenance_class: "verified_real" });
            const res = await withFarmerAuth(jest.fn(async () => new Response("ok")) as any)(mockRequest() as any);
            expect(await res.text()).toBe("ok");
        });

        it("denies a HELD mapping (provenance NULL — the 36 unclassified rows)", async () => {
            primeTokenUser();
            primeProfile("farmer");
            primeFarmerMapping({ id: "held_row", provenance_class: null });
            const handler = jest.fn(async () => new Response("ok"));
            const res = await withFarmerAuth(handler as any)(mockRequest() as any);
            expect(res.status).toBe(403);
            expect(await res.json()).toEqual({ error: "Farmer record is held pending owner classification" });
            expect(handler).not.toHaveBeenCalled();
        });

        it("denies synthetic/unknown provenance", async () => {
            for (const prov of ["synthetic", "unknown"]) {
                jest.clearAllMocks();
                mockCreateClient.mockReturnValue(mockSupabase as any);
                primeTokenUser();
                primeProfile("farmer");
                primeFarmerMapping({ id: "held_row", provenance_class: prov });
                const res = await withFarmerAuth(jest.fn() as any)(mockRequest() as any);
                expect(res.status).toBe(403);
            }
        });

        it("denies a farmer role with NO mapped farmer row (unlinked identity)", async () => {
            primeTokenUser();
            primeProfile("farmer");
            primeFarmerMapping(null);
            const res = await withFarmerAuth(jest.fn() as any)(mockRequest() as any);
            expect(res.status).toBe(403);
            expect(await res.json()).toEqual({ error: "No farmer record linked to this identity" });
        });

        it("denies customer/admin roles on the seller lane outright", async () => {
            for (const role of ["customer", "admin"]) {
                jest.clearAllMocks();
                mockCreateClient.mockReturnValue(mockSupabase as any);
                primeTokenUser();
                primeProfile(role);
                const res = await withFarmerAuth(jest.fn() as any)(mockRequest() as any);
                expect(res.status).toBe(403);
            }
        });

        it("a provenance lookup transport failure is a named 500, never a pass-through", async () => {
            primeTokenUser();
            primeProfile("farmer");
            mockSupabase.maybeSingle.mockResolvedValueOnce({
                data: null,
                error: { message: "connection reset" },
            });
            const res = await withFarmerAuth(jest.fn() as any)(mockRequest() as any);
            expect(res.status).toBe(500);
        });
    });
});
