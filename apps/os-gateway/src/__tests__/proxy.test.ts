import { NextRequest, NextResponse } from "next/server";
import { middleware as proxy } from "../middleware";
import crypto from "crypto";

describe("Gateway Security Proxy Unit Tests", () => {
    const SECRET = "test-session-secret-key-2026";
    const ADMIN_SESSION_COOKIE = "jayeone_admin_session";

    const generateSignature = (value: string, secret: string) => {
        return crypto
            .createHmac("sha256", secret)
            .update(value)
            .digest("hex");
    };

    beforeEach(() => {
        process.env.ADMIN_SESSION_SECRET = SECRET;
        jest.clearAllMocks();
    });

    it("should allow public page routes without session", async () => {
        const req = new NextRequest("http://localhost:3000/store");
        const res = await proxy(req);
        
        // When proxy allows access, it returns a NextURL rewrite or NextResponse.next() (Headers: x-middleware-next: 1)
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    it("should allow /admin login page without session", async () => {
        const req = new NextRequest("http://localhost:3000/admin");
        const res = await proxy(req);
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    it("should allow /api/admin/auth (login endpoint) without session", async () => {
        const req = new NextRequest("http://localhost:3000/api/admin/auth");
        const res = await proxy(req);
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    it("should redirect protected page routes to login page (/admin) if cookie is missing", async () => {
        const req = new NextRequest("http://localhost:3000/admin/dashboard");
        const res = await proxy(req);
        expect(res.status).toBe(307); // NextResponse.redirect defaults to 307 Temporary Redirect
        expect(res.headers.get("location")).toBe("http://localhost:3000/admin");
    });

    it("should redirect protected page routes to login page if cookie is tampered", async () => {
        const req = new NextRequest("http://localhost:3000/admin/dashboard");
        req.cookies.set(ADMIN_SESSION_COOKIE, `authenticated:${Date.now()}.badsignature12345`);

        const res = await proxy(req);
        expect(res.status).toBe(307);
        expect(res.headers.get("location")).toBe("http://localhost:3000/admin");
    });

    it("should return 401 for protected API routes if cookie is missing", async () => {
        const req = new NextRequest("http://localhost:3000/api/admin/orders/status");
        const res = await proxy(req);
        expect(res.status).toBe(401);
        const data = await res.json();
        expect(data.success).toBe(false);
        expect(data.error).toBe("Unauthorized");
    });

    it("should allow protected page routes if valid signed session cookie is present", async () => {
        const value = `authenticated:${Date.now()}`;
        const signature = generateSignature(value, SECRET);
        const cookieValue = `${value}.${signature}`;

        const req = new NextRequest("http://localhost:3000/admin/dashboard");
        req.cookies.set(ADMIN_SESSION_COOKIE, cookieValue);

        const res = await proxy(req);
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    it("should allow protected API routes if valid signed session cookie is present", async () => {
        const value = `authenticated:${Date.now()}`;
        const signature = generateSignature(value, SECRET);
        const cookieValue = `${value}.${signature}`;

        const req = new NextRequest("http://localhost:3000/api/admin/orders/status");
        req.cookies.set(ADMIN_SESSION_COOKIE, cookieValue);

        const res = await proxy(req);
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });
});
