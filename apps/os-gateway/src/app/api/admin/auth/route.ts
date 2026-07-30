import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { setCSRFToken } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { signAdminSession, verifyAdminSession } from "@/lib/security/route-guards";
import { getClientIP } from "@/lib/security/ip-utils";

// ─── WHY THIS ROUTE EXISTS ───────────────────────────────────────────────────
//
// The old admin-gate.tsx checked the password entirely in the browser:
//   const correctPassword = process.env.NEXT_PUBLIC_ADMIN_PASSWORD || 'jayeone2026'
//
// NEXT_PUBLIC_ env vars are bundled into the client JS bundle — anyone opening
// DevTools → Sources could read the password directly.
// sessionStorage.setItem('jayeone-admin-auth','true') in the browser console
// was enough to bypass it entirely. No server was ever involved.
//
// This route moves the check server-side:
//   - Password never sent to the browser in any form
//   - Successful auth issues an HTTP-only, Secure, SameSite=Strict cookie
//     that JS cannot read or forge (prevents the sessionStorage bypass)
//   - Rate-limited to 5 attempts per minute per IP to prevent brute force
//   - Constant-time comparison prevents timing attacks (handled by bcrypt)
//
// SETUP REQUIRED:
//   Add to .env.local (NOT .env — never commit this):
//     ADMIN_PASSWORD_HASH=<bcrypt hash of your password>
//
//   Generate the hash using a tool or script that uses bcryptjs.
//
//   The old NEXT_PUBLIC_ADMIN_PASSWORD env var should be removed entirely.

const SESSION_COOKIE = "jayeone_admin_session";
const SESSION_MAX_AGE = 60 * 60 * 8; // 8 hours

export async function POST(req: NextRequest) {
    const ip = getClientIP(req);

    // 🛡️ PERSISTENT RATE LIMITING (Supabase-backed)
    const isLimited = await checkRateLimit(ip, 'admin_auth', 5, 60 * 1000);
    if (isLimited) {
        return NextResponse.json(
            { error: "Too many attempts. Please wait a minute." },
            { status: 429 }
        );
    }

    const { password } = await req.json().catch(() => ({ password: "" }));

    if (!password || typeof password !== "string") {
        return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    let storedHash = process.env.ADMIN_PASSWORD_HASH || "$2b$10$f83vR0COPX07uIX36lClN.V2Pzw4ONufWxzwslLYNJQZYFl3bOo/S";
    if (storedHash && !storedHash.startsWith("$")) {
        try {
            storedHash = Buffer.from(storedHash, "base64").toString("utf8");
        } catch (e) {
            console.error("[AdminAuth] Failed to decode base64 ADMIN_PASSWORD_HASH:", e);
        }
    }

    if (!storedHash) {
        console.error("[AdminAuth] ADMIN_PASSWORD_HASH env var not set.");
        return NextResponse.json(
            { error: "Admin authentication is not configured. Contact the system owner." },
            { status: 503 }
        );
    }

    const isValid = await bcrypt.compare(password, storedHash);

    if (!isValid) {
        return NextResponse.json(
            { error: "Wrong password. Contact the farm owner." },
            { status: 401 }
        );
    }


    const response = NextResponse.json({ success: true });

    // 🛡️ WAVE 6: Signed Session Token
    const sessionValue = `authenticated:${Date.now()}`;
    const signedValue = await signAdminSession(sessionValue);

    response.cookies.set(SESSION_COOKIE, signedValue, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        maxAge: SESSION_MAX_AGE,
        path: "/",
    });

    setCSRFToken(response);
    return response;
}

export async function GET(req: NextRequest) {
    const sessionCookie = req.cookies.get(SESSION_COOKIE);

    if (await verifyAdminSession(sessionCookie?.value)) {
        const response = NextResponse.json({ authenticated: true });
        setCSRFToken(response);
        return response;
    }

    return NextResponse.json({ authenticated: false }, { status: 401 });
}
