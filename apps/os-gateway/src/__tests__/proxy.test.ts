import { NextRequest, NextResponse } from "next/server";
import { middleware as proxy } from "../proxy";
import crypto from "crypto";

// Dynamic import inside middleware: intercept it so bearer-path tests never
// touch the real Supabase client.
jest.mock("@/lib/security/auth-utils", () => ({
    getAuthenticatedUser: jest.fn().mockResolvedValue(null),
}));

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
        process.env.CRON_SECRET = "cron-secret-64-hex-test-value-0000000000000000";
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
        req.cookies.set(ADMIN_SESSION_COOKIE, `admin:${Date.now()}.badsignature12345`);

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
        const value = `admin:${Date.now()}`;
        const signature = generateSignature(value, SECRET);
        const cookieValue = `${value}.${signature}`;

        const req = new NextRequest("http://localhost:3000/admin/dashboard");
        req.cookies.set(ADMIN_SESSION_COOKIE, cookieValue);

        const res = await proxy(req);
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    it("should allow protected API routes if valid signed session cookie is present", async () => {
        const value = `admin:${Date.now()}`;
        const signature = generateSignature(value, SECRET);
        const cookieValue = `${value}.${signature}`;

        const req = new NextRequest("http://localhost:3000/api/admin/orders/status");
        req.cookies.set(ADMIN_SESSION_COOKIE, cookieValue);

        const res = await proxy(req);
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    // r89 pins — money-flow kill fixes (P3/P4 runtime proofs)

    it("should allow /api/orders/webhook (Razorpay server-to-server) without auth — route self-verifies HMAC", async () => {
        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: JSON.stringify({ event: "payment.captured" }),
        });
        const res = await proxy(req);
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    it("should accept Bearer CRON_SECRET at the edge for /api/cron/* (requireCronSecret re-verifies inside the route)", async () => {
        const req = new NextRequest("http://localhost:3000/api/cron/health-check");
        req.headers.set("Authorization", `Bearer ${process.env.CRON_SECRET}`);
        const res = await proxy(req);
        expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    it("should reject a WRONG bearer on /api/cron/* with 401 Zero-Trust", async () => {
        const req = new NextRequest("http://localhost:3000/api/cron/health-check");
        req.headers.set("Authorization", "Bearer definitely-not-the-cron-secret");
        const res = await proxy(req);
        expect(res.status).toBe(401);
        const data = await res.json();
        expect(data.error).toBe("Unauthorized Access Blocked by Zero-Trust Proxy");
    });

    it("should NOT accept a CRON_SECRET bearer outside /api/cron/*", async () => {
        const req = new NextRequest("http://localhost:3000/api/orders/status");
        req.headers.set("Authorization", `Bearer ${process.env.CRON_SECRET}`);
        const res = await proxy(req);
        expect(res.status).toBe(401);
    });

    it("should set Access-Control-Allow-Origin header for allowed dev origins", async () => {
        const req = new NextRequest("http://localhost:3000/api/health", {
            headers: { origin: "http://localhost:5173" }
        });
        const res = await proxy(req);
        expect(res.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5173");
        expect(res.headers.get("Vary")).toBe("Origin");
    });

    it("should NOT set Access-Control-Allow-Origin header for unauthorized origins", async () => {
        const req = new NextRequest("http://localhost:3000/api/health", {
            headers: { origin: "http://attacker.com" }
        });
        const res = await proxy(req);
        expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
        // Vary is unconditional: even rejected origins produce an Origin-keyed response.
        expect(res.headers.get("Vary")).toBe("Origin");
    });

    it("should set Access-Control-Allow-Origin header for Capacitor 8 Android origins", async () => {
        const req = new NextRequest("http://localhost:3000/api/health", {
            headers: { origin: "https://localhost" }
        });
        const res = await proxy(req);
        expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://localhost");
        expect(res.headers.get("Vary")).toBe("Origin");
    });

    it("should answer OPTIONS preflight with CORS headers for the iOS Capacitor origin", async () => {
        const req = new NextRequest("http://localhost:3000/api/health", {
            method: "OPTIONS",
            headers: { origin: "capacitor://localhost" }
        });
        const res = await proxy(req);
        expect(res.headers.get("Access-Control-Allow-Origin")).toBe("capacitor://localhost");
        expect(res.headers.get("Access-Control-Allow-Methods")).toBe("GET, POST, PUT, DELETE, OPTIONS");
        expect(res.headers.get("Vary")).toBe("Origin");
    });

    it("should reflect env-configured SPA origins (NEXT_PUBLIC_CUSTOMER_APP_URL)", async () => {
        const prev = process.env.NEXT_PUBLIC_CUSTOMER_APP_URL;
        process.env.NEXT_PUBLIC_CUSTOMER_APP_URL = "https://customer.example.com";
        try {
            const req = new NextRequest("http://localhost:3000/api/health", {
                headers: { origin: "https://customer.example.com" }
            });
            const res = await proxy(req);
            expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://customer.example.com");
        } finally {
            if (prev === undefined) delete process.env.NEXT_PUBLIC_CUSTOMER_APP_URL;
            else process.env.NEXT_PUBLIC_CUSTOMER_APP_URL = prev;
        }
    });
});
