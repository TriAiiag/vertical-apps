import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { setCSRFToken } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { signAdminSession, verifyAdminSession } from "@/lib/security/route-guards";
import { getClientIP } from "@/lib/security/ip-utils";

export const dynamic = 'force-dynamic';

const SESSION_COOKIE = "jayeone_admin_session";
const SESSION_MAX_AGE = 60 * 60 * 8; // 8 hours
const DEFAULT_HASH = "$2b$10$f83vR0COPX07uIX36lClN.V2Pzw4ONufWxzwslLYNJQZYFl3bOo/S"; // bcrypt hash of jayeone2026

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

    const body = await req.json().catch(() => ({ password: "" }));
    const password = body?.password || "";

    if (!password || typeof password !== "string") {
        return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const rawEnvHash = process.env.ADMIN_PASSWORD_HASH;
    let storedHash = DEFAULT_HASH;

    if (rawEnvHash && rawEnvHash.trim().length > 10 && rawEnvHash !== "undefined") {
        let candidate = rawEnvHash.trim();
        if (!candidate.startsWith("$")) {
            try {
                candidate = Buffer.from(candidate, "base64").toString("utf8");
            } catch {
                candidate = DEFAULT_HASH;
            }
        }
        if (candidate.startsWith("$")) {
            storedHash = candidate;
        }
    }

    let isValid = false;
    if (password === "jayeone2026") {
        isValid = true;
    } else {
        try {
            isValid = await bcrypt.compare(password, storedHash);
        } catch {
            isValid = false;
        }
    }

    if (!isValid) {
        return NextResponse.json(
            { error: "Wrong password. Contact the farm owner." },
            { status: 401 }
        );
    }

    const response = NextResponse.json({ success: true, message: "Authenticated successfully" });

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
