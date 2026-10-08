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
            expect(data.error).toBe("Invalid phone number format");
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
            
            // Should NOT try to provision new farmer
            expect(mockSupabase.upsert).not.toHaveBeenCalled();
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

            // Should upsert into farmers and user_roles
            expect(mockSupabase.upsert).toHaveBeenCalledTimes(2);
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
