import { NextRequest } from "next/server";
import { getAuthenticatedUser } from "../lib/security/auth-utils";
import { createClient } from "@supabase/supabase-js";

jest.mock("@supabase/supabase-js", () => ({
    createClient: jest.fn()
}));

const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>;

function bearerReq(token: string): NextRequest {
    return new NextRequest("http://localhost:3000/api/orders", {
        headers: { authorization: `Bearer ${token}` }
    });
}

describe("getAuthenticatedUser dev-bypass acceptance gate (R2-2)", () => {
    const prevEnv = process.env.NODE_ENV;
    const prevFlag = process.env.ENABLE_DEV_BYPASS;

    afterEach(() => {
        process.env.NODE_ENV = prevEnv;
        if (prevFlag === undefined) delete process.env.ENABLE_DEV_BYPASS;
        else process.env.ENABLE_DEV_BYPASS = prevFlag;
        jest.clearAllMocks();
    });

    it("must NOT accept BYPASS_TOKEN_123 in development when ENABLE_DEV_BYPASS is unset", async () => {
        process.env.NODE_ENV = "development";
        delete process.env.ENABLE_DEV_BYPASS;
        // Flag off: the static token must get NO special treatment - it is
        // fed to the real Supabase verification path, which rejects it.
        const getUser = jest.fn().mockResolvedValue({
            data: { user: null },
            error: { message: "Invalid API key" }
        });
        mockCreateClient.mockReturnValue({ auth: { getUser } } as any);

        const user = await getAuthenticatedUser(bearerReq("BYPASS_TOKEN_123"));

        expect(user).toBeNull();
        // The REAL path ran: the static bearer was submitted for verification.
        expect(mockCreateClient).toHaveBeenCalled();
        expect(getUser).toHaveBeenCalled();
    });

    it("must accept BYPASS_TOKEN_123 in development when ENABLE_DEV_BYPASS=true", async () => {
        process.env.NODE_ENV = "development";
        process.env.ENABLE_DEV_BYPASS = "true";

        const user = await getAuthenticatedUser(bearerReq("BYPASS_TOKEN_123"));

        expect(user?.id).toBe("00000000-0000-0000-0000-000000000000");
        expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it("must NOT accept BYPASS_TOKEN_123 when NODE_ENV is production, even with the flag on", async () => {
        process.env.NODE_ENV = "production";
        process.env.ENABLE_DEV_BYPASS = "true";

        // Non-bypass path: a real Supabase client is built and rejects the static token.
        const getUser = jest.fn().mockResolvedValue({ data: { user: null }, error: { message: "invalid" } });
        mockCreateClient.mockReturnValue({ auth: { getUser } } as any);

        const user = await getAuthenticatedUser(bearerReq("BYPASS_TOKEN_123"));

        expect(user).toBeNull();
        expect(mockCreateClient).toHaveBeenCalled();
    });
});
