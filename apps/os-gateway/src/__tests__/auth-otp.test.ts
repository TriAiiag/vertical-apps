import { NextRequest } from "next/server";
import { POST as sendOtp } from "../app/api/auth/otp/send/route";
import { POST as verifyOtp } from "../app/api/auth/otp/verify/route";
import { getSupabaseServerAdmin, getSupabaseBrowserClient } from "../lib/supabase";

jest.mock("../lib/supabase", () => ({
    getSupabaseServerAdmin: jest.fn(),
    // 34da1b5 switched the OTP routes to the anon/browser client for the
    // auth flows (service-role key 401s on signInWithOtp). The mock must
    // cover both factories or the routes throw before reaching the asserts.
    getSupabaseBrowserClient: jest.fn()
}));

const mockGetSupabaseServerAdmin = getSupabaseServerAdmin as jest.MockedFunction<typeof getSupabaseServerAdmin>;
const mockGetSupabaseBrowserClient = getSupabaseBrowserClient as jest.MockedFunction<typeof getSupabaseBrowserClient>;

function createMockRequest(body: any): NextRequest {
    return {
        json: async () => body,
        headers: new Headers({ "content-type": "application/json" }),
    } as any as NextRequest;
}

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
            insert: jest.fn().mockResolvedValue({}),
            upsert: jest.fn().mockResolvedValue({})
        };
        mockGetSupabaseServerAdmin.mockReturnValue(mockSupabase);
        mockGetSupabaseBrowserClient.mockReturnValue(mockSupabase);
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
            // r194 chair fix-forward (#103): 63a197b replaced raw Supabase error
            // pass-through with the user-facing Telugu message. The old assertion
            // expected the stale pass-through contract; assert the actual contract.
            expect(data.error).toBe("ఓటీపీ పంపడం విఫలమైంది. దయచేసి సరైన ఫోన్ నంబర్‌ను నమోదు చేసి మళ్లీ ప్రయత్నించండి.");
        });
    });

    describe("POST /api/auth/otp/verify", () => {
        it("should successfully verify OTP and return session for existing farmer", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: {
                    user: { id: "user_123" },
                    session: { access_token: "jwt_token", refresh_token: "ref_token", expires_at: 1000 }
                },
                error: null
            });
            mockSupabase.single.mockResolvedValueOnce({ data: { id: "user_123" }, error: null });

            const req = createMockRequest({ phone: "+1234567890", token: "123456" });
            const response = await verifyOtp(req);
            const data = await response.json();

            expect(response.status).toBe(200);
            expect(data.success).toBe(true);
            expect(data.session.access_token).toBe("jwt_token");
            expect(data.farmer_id).toBe("user_123");

            // Should NOT provision a new farmer row (lookup is fine —
            // provisioning is the upsert, and there must be exactly one
            // upsert total: the profiles.role authority write)
            expect(mockSupabase.upsert).toHaveBeenCalledTimes(1);

            // F22 (Brief 1 Option A): login must still guarantee the guard's
            // read — profiles.role is upserted even for existing users.
            expect(mockSupabase.from).toHaveBeenCalledWith("profiles");
            expect(mockSupabase.upsert).toHaveBeenCalledWith(
                { id: "user_123", role: "farmer" },
                { onConflict: "id" }
            );
        });

        it("should provision a new farmer if they do not exist after verifying OTP", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: {
                    user: { id: "new_user_123" },
                    session: { access_token: "jwt_token", refresh_token: "ref_token", expires_at: 1000 }
                },
                error: null
            });
            // Return null for farmer lookup
            mockSupabase.single.mockResolvedValueOnce({ data: null, error: null });

            const req = createMockRequest({ phone: "+1234567890", token: "123456" });
            const response = await verifyOtp(req);
            const data = await response.json();

            expect(response.status).toBe(200);
            expect(data.farmer_id).toBe("new_user_123");

            // Should upsert into farmers (provisioning) AND profiles (role authority)
            expect(mockSupabase.from).toHaveBeenCalledWith("farmers");
            expect(mockSupabase.from).toHaveBeenCalledWith("profiles");
            expect(mockSupabase.upsert).toHaveBeenCalledTimes(2);
            expect(mockSupabase.upsert).toHaveBeenCalledWith(
                { id: "new_user_123", role: "farmer" },
                { onConflict: "id" }
            );
        });

        it("should set profiles.role=customer (not provision a farmer) when role=customer", async () => {
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: {
                    user: { id: "cust_123" },
                    session: { access_token: "jwt_token", refresh_token: "ref_token", expires_at: 1000 }
                },
                error: null
            });
            mockSupabase.single.mockResolvedValueOnce({ data: { id: "cust_123" }, error: null });

            const req = createMockRequest({ phone: "+1234567890", token: "654321", role: "customer" });
            const response = await verifyOtp(req);
            const data = await response.json();

            expect(response.status).toBe(200);
            expect(data.farmer_id).toBe("cust_123");
            // No farmers provisioning: the single upsert is profiles.role
            expect(mockSupabase.upsert).toHaveBeenCalledTimes(1);
            expect(mockSupabase.upsert).toHaveBeenCalledWith(
                { id: "cust_123", role: "customer" },
                { onConflict: "id" }
            );
        });

        it("dev bypass should still guarantee profiles.role for the bypass identity", async () => {
            const prevEnv = process.env.NODE_ENV;
            const prevFlag = process.env.ENABLE_DEV_BYPASS;
            process.env.NODE_ENV = "development";
            process.env.ENABLE_DEV_BYPASS = "true";
            try {
                const req = createMockRequest({ phone: "+1234567890", token: "123456" });
                const response = await verifyOtp(req);
                const data = await response.json();

                expect(response.status).toBe(200);
                expect(data.session.access_token).toBe("BYPASS_TOKEN_123");
                expect(mockSupabase.upsert).toHaveBeenCalledWith(
                    { id: "00000000-0000-0000-0000-000000000000", role: "farmer", display_name: "Dev Bypass" },
                    { onConflict: "id" }
                );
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
            // Real-verify path must run and fail closed: un-mocked verifyOtp
            // resolves undefined and would 500, so pin the error contract.
            mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
                data: { user: null, session: null },
                error: { message: "Invalid OTP." }
            });
            try {
                const req = createMockRequest({ phone: "+1234567890", token: "123456" });
                const response = await verifyOtp(req);

                expect(response.status).toBe(401);
                // Proves the REAL Supabase path executed (not another 401 source).
                expect(mockSupabase.auth.verifyOtp).toHaveBeenCalledWith({
                    phone: "+1234567890",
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

            const req = createMockRequest({ phone: "+1234567890", token: "000000" });
            const response = await verifyOtp(req);
            const data = await response.json();

            expect(response.status).toBe(401);
            expect(data.success).toBe(false);
            expect(data.error).toBe("Token has expired or is invalid");
        });
    });
});
