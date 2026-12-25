import { NextRequest } from "next/server";
import { POST as sendOtp } from "../app/api/auth/otp/send/route";
import { POST as verifyOtp } from "../app/api/auth/otp/verify/route";
import { getSupabaseServerAdmin, getSupabaseBrowserClient } from "../lib/supabase";

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'mocked-anon-key';

// The real limiter talks to Upstash (no env in CI → hangs). Mocking it is
// the established convention in this suite family (arbiter/payout/w1).
jest.mock("../lib/security/rate-limit", () => ({
    checkRateLimit: jest.fn(async () => false),
    refundRateLimit: jest.fn(),
}));

jest.mock("../lib/supabase", () => ({
    getSupabaseServerAdmin: jest.fn(),
    // 34da1b5 switched the OTP routes to the anon/browser client for the
    // auth flows (service-role key 401s on signInWithOtp). The mock must
    // cover both factories or the routes throw before reaching the asserts.
    getSupabaseBrowserClient: jest.fn()
}));

// WO-IC-001 (W3): the verify route creates a STATELESS per-request GoTrue
// client via createClient (persistSession/autoRefreshToken false) instead
// of the shared singleton. Mock the factory so each call is observable.
jest.mock("@supabase/supabase-js", () => ({
    createClient: jest.fn()
}));

import { createClient } from "@supabase/supabase-js";
const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>;

const mockGetSupabaseServerAdmin = getSupabaseServerAdmin as jest.MockedFunction<typeof getSupabaseServerAdmin>;
const mockGetSupabaseBrowserClient = getSupabaseBrowserClient as jest.MockedFunction<typeof getSupabaseBrowserClient>;

function createMockRequest(body: any): NextRequest {
    return {
        json: async () => body,
        headers: new Headers({ "content-type": "application/json" }),
    } as any as NextRequest;
}

const VALID_INDIAN_PHONE = "+919876543210";

describe("Auth OTP API Endpoints", () => {
    let mockSupabase: any;

    beforeEach(() => {
        mockSupabase = {
            auth: {
                signInWithOtp: jest.fn(),
                verifyOtp: jest.fn()
            },
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn(),
            maybeSingle: jest.fn(),
            insert: jest.fn().mockResolvedValue({}),
            upsert: jest.fn().mockResolvedValue({}),
            rpc: jest.fn()
        };
        mockGetSupabaseServerAdmin.mockReturnValue(mockSupabase);
        mockGetSupabaseBrowserClient.mockReturnValue(mockSupabase);
        // The stateless OTP client and the admin client share the mock
        // surface; createClient call args are asserted separately below.
        mockCreateClient.mockReturnValue(mockSupabase as any);
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    describe("POST /api/auth/otp/send", () => {
        it("should successfully send an OTP to a valid phone number", async () => {
            mockSupabase.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });

            const req = createMockRequest({ phone: "+1234567890" });
            const response = await sendOtp(req);
            const data = await response.json();

            expect(response.status).toBe(200);
            expect(data.success).toBe(true);
            expect(mockSupabase.auth.signInWithOtp).toHaveBeenCalledWith({ phone: "+1234567890" });
        });

        it("should return a 400 error if phone number is too short", async () => {
            const req = createMockRequest({ phone: "123" });
            const response = await sendOtp(req);
            const data = await response.json();

            expect(response.status).toBe(400);
            expect(data.success).toBe(false);
            expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
        });

        it("should return a 400 error if Supabase fails to send OTP", async () => {
            mockSupabase.auth.signInWithOtp.mockResolvedValueOnce({
                data: null,
                error: { message: "Invalid phone number format" }
            });

            const req = createMockRequest({ phone: "+1234567890" });
            const response = await sendOtp(req);
            const data = await response.json();

            expect(response.status).toBe(400);
            // r194 chair fix-forward (#103) / r195 NN-21: route returns user-facing Telugu message
            expect(data.error).toBe("ఓటీపీ పంపడం విఫలమైంది. దయచేసి సరైన ఫోన్ నంబర్‌ను నమోదు చేసి మళ్లీ ప్రయత్నించండి.");
        });
    });

    describe("POST /api/auth/otp/verify (WO-IC-001 T4 containment)", () => {
        it("T-C3: verifies OTP, returns the trusted surrogate id from the actual mapping, and performs ZERO provisioning writes", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: {
                    user: { id: "user_123" },
                    session: { access_token: "jwt_token", refresh_token: "ref_token", expires_at: 1000 }
                },
                error: null
            });
            // Surrogate mapping: farmers.user_id = user_123 → row id farmer_row_1
            // (deliberately DIFFERENT from the auth uid: the mapping is by
            // user_id, not by the id-as-userId quirk).
            mockSupabase.maybeSingle.mockResolvedValueOnce({ data: { id: "farmer_row_1" }, error: null });

            const req = createMockRequest({ phone: VALID_INDIAN_PHONE, token: "123456" });
            const response = await verifyOtp(req);
            const data = await response.json();

            expect(response.status).toBe(200);
            expect(data.success).toBe(true);
            expect(data.session.access_token).toBe("jwt_token");
            expect(data.farmer_id).toBe("farmer_row_1");

            // T-C3: zero profile-role writes, zero farmer provisioning.
            expect(mockSupabase.upsert).not.toHaveBeenCalled();
            expect(mockSupabase.from).toHaveBeenCalledWith("farmers");
            expect(mockSupabase.from).not.toHaveBeenCalledWith("profiles");
            expect(mockSupabase.eq).toHaveBeenCalledWith("user_id", "user_123");
        });

        it("T-C3: caller-supplied role in the body is ignored (no self-service role escalation)", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: {
                    user: { id: "cust_123" },
                    session: { access_token: "jwt_token", refresh_token: "ref_token", expires_at: 1000 }
                },
                error: null
            });
            mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: null });

            const req = createMockRequest({ phone: VALID_INDIAN_PHONE, token: "654321", role: "farmer" });
            const response = await verifyOtp(req);
            const data = await response.json();

            expect(response.status).toBe(200);
            // No mapping → no fabricated surrogate id.
            expect(data.farmer_id).toBeNull();
            // The attacker-supplied role never reached any write path.
            expect(mockSupabase.upsert).not.toHaveBeenCalled();
            expect(mockSupabase.from).not.toHaveBeenCalledWith("profiles");
        });

        it("T-C3: the GoTrue client is stateless and per-request (persistSession/autoRefreshToken false)", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValue({
                data: {
                    user: { id: "user_a" },
                    session: { access_token: "t", refresh_token: "r", expires_at: 1 }
                },
                error: null
            });
            mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });

            await verifyOtp(createMockRequest({ phone: VALID_INDIAN_PHONE, token: "111111" }));
            await verifyOtp(createMockRequest({ phone: VALID_INDIAN_PHONE, token: "222222" }));

            // A fresh client per request (two requests → at least two factory
            // calls), always with session persistence disabled.
            expect(mockCreateClient.mock.calls.length).toBeGreaterThanOrEqual(2);
            for (const call of mockCreateClient.mock.calls) {
                expect((call[2] as any)?.auth?.persistSession).toBe(false);
                expect((call[2] as any)?.auth?.autoRefreshToken).toBe(false);
            }
        });

        it("W3: rejects a non-Indian / invalid phone format fail-closed (400) before any OTP call", async () => {
            const req = createMockRequest({ phone: "+1234567890", token: "123456" });
            const response = await verifyOtp(req);

            expect(response.status).toBe(400);
            expect(mockSupabase.auth.verifyOtp).not.toHaveBeenCalled();
        });

        it("W3: accepts legacy Indian formats by canonicalizing them before the OTP call", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: { user: { id: "u" }, session: { access_token: "t", refresh_token: "r", expires_at: 1 } },
                error: null
            });
            mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: null });

            const req = createMockRequest({ phone: "098765-43210", token: "123456" });
            const response = await verifyOtp(req);

            expect(response.status).toBe(200);
            expect(mockSupabase.auth.verifyOtp).toHaveBeenCalledWith({
                phone: "+919876543210",
                token: "123456",
                type: "sms"
            });
        });

        it("T-C3: a surrogate mapping lookup failure is a named 500, never treated as absence", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: { user: { id: "user_123" }, session: { access_token: "t", refresh_token: "r", expires_at: 1 } },
                error: null
            });
            mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: { message: "connection reset" } });

            const req = createMockRequest({ phone: VALID_INDIAN_PHONE, token: "123456" });
            const response = await verifyOtp(req);

            expect(response.status).toBe(500);
        });

        it("dev bypass issues the synthetic session with ZERO database writes (no role provisioning)", async () => {
            const prevEnv = process.env.NODE_ENV;
            const prevFlag = process.env.ENABLE_DEV_BYPASS;
            process.env.NODE_ENV = "development";
            process.env.ENABLE_DEV_BYPASS = "true";
            try {
                mockSupabase.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
                const req = createMockRequest({ phone: VALID_INDIAN_PHONE, token: "123456" });
                const response = await verifyOtp(req);
                const data = await response.json();

                expect(response.status).toBe(200);
                expect(data.session.access_token).toBe("BYPASS_TOKEN_123");
                // No role/identity writes of any kind on the bypass path.
                expect(mockSupabase.upsert).not.toHaveBeenCalled();
                expect(mockSupabase.from).not.toHaveBeenCalledWith("profiles");
            } finally {
                process.env.NODE_ENV = prevEnv;
                if (prevFlag === undefined) delete process.env.ENABLE_DEV_BYPASS;
                else process.env.ENABLE_DEV_BYPASS = prevFlag;
            }
        });

        it("dev bypass must NOT fire when ENABLE_DEV_BYPASS is unset, even in development", async () => {
            const prevEnv = process.env.NODE_ENV;
            const prevFlag = process.env.ENABLE_DEV_BYPASS;
            process.env.NODE_ENV = "development";
            delete process.env.ENABLE_DEV_BYPASS;
            // Real-verify path must run and fail closed.
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: { user: null, session: null },
                error: { message: "Invalid OTP." }
            });
            try {
                const req = createMockRequest({ phone: VALID_INDIAN_PHONE, token: "123456" });
                const response = await verifyOtp(req);

                expect(response.status).toBe(401);
                expect(mockSupabase.auth.verifyOtp).toHaveBeenCalledWith({
                    phone: VALID_INDIAN_PHONE,
                    token: "123456",
                    type: "sms"
                });
                expect(mockSupabase.upsert).not.toHaveBeenCalled();
            } finally {
                process.env.NODE_ENV = prevEnv;
                if (prevFlag === undefined) delete process.env.ENABLE_DEV_BYPASS;
                else process.env.ENABLE_DEV_BYPASS = prevFlag;
            }
        });

        it("should return a 401 error for an invalid OTP token", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: { user: null, session: null },
                error: { message: "Token has expired or is invalid" }
            });

            const req = createMockRequest({ phone: VALID_INDIAN_PHONE, token: "000000" });
            const response = await verifyOtp(req);
            const data = await response.json();

            expect(response.status).toBe(401);
            expect(data.success).toBe(false);
            expect(data.error).toBe("Token has expired or is invalid");
        });
    });
});
