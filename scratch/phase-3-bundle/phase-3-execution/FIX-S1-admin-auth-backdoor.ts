/**
 * FIX-S1: Remove Hardcoded Admin Backdoor Password
 *
 * P0 ID: S-1 (Agent 1, Security Hat)
 * File: apps/os-gateway/src/app/api/admin/auth/route.ts
 *
 * Problem:
 *   Line 12: const DEFAULT_HASH = "$2b$10$f83vR0COPX07uIX36lClN.V2Pzw4ONufWxzwslLYNJQZYFl3bOo/S";
 *   Line 51: if (password === "jayeone2026") { isValid = true; }
 *
 *   The literal string "jayeone2026" is a hardcoded backdoor. Anyone with source
 *   access (developers, CI logs, git history, repo forks) has admin access.
 *
 * Fix:
 *   1. Remove the hardcoded `=== "jayeone2026"` short-circuit at line 51.
 *   2. Remove the DEFAULT_HASH fallback at line 12 + 34. If ADMIN_PASSWORD_HASH
 *      env var is not set, AUTHENTICATION FAILS. No backdoor fallback.
 *   3. Use ONLY bcrypt.compare against the env-var-provided hash.
 *
 * Behavioral eval: eval_no_hardcoded_admin_password (already in Phase 1 bundle)
 * Will FAIL today, PASS after this fix.
 *
 * Deployment note:
 *   Before merging, ensure ADMIN_PASSWORD_HASH env var is set in production
 *   to a valid bcrypt hash of the real admin password. If not set, admin login
 *   will be impossible (which is the correct secure default).
 *
 * Rotate the password after merge — "jayeone2026" is in git history forever.
 */

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { setCSRFToken } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { signAdminSession, verifyAdminSession } from "@/lib/security/route-guards";
import { getClientIP } from "@/lib/security/ip-utils";

export const dynamic = 'force-dynamic';

const SESSION_COOKIE = "jayeone_admin_session";
const SESSION_MAX_AGE = 60 * 60 * 8; // 8 hours

// COOKIE FORMAT: "admin:<timestamp>" — must match verifyAdminSession() in route-guards.ts (fixes S-3)
const COOKIE_ROLE = "admin";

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

    // 🔐 SECURITY FIX (S-1): No hardcoded fallback hash.
    // The ADMIN_PASSWORD_HASH env var MUST be set. If missing, auth fails.
    // Generate a hash with: node -e "console.log(require('bcryptjs').hashSync('YOUR_PASSWORD', 10))"
    const storedHash = process.env.ADMIN_PASSWORD_HASH;
    if (!storedHash || !storedHash.startsWith("$2")) {
        console.error("[Admin Auth] ADMIN_PASSWORD_HASH env var not set or invalid. Admin login disabled.");
        return NextResponse.json(
            { error: "Admin authentication not configured. Set ADMIN_PASSWORD_HASH env var." },
            { status: 503 }
        );
    }

    // 🔐 SECURITY FIX (S-1): Removed hardcoded `password === "jayeone2026"` backdoor.
    // Use ONLY bcrypt.compare against the env-var-provided hash.
    let isValid = false;
    try {
        isValid = await bcrypt.compare(password, storedHash);
    } catch (err) {
        console.error("[Admin Auth] bcrypt.compare error:", err);
        isValid = false;
    }

    if (!isValid) {
        return NextResponse.json(
            { error: "Wrong password. Contact the farm owner." },
            { status: 401 }
        );
    }

    const response = NextResponse.json({ success: true, message: "Authenticated successfully" });

    // 🔐 SECURITY FIX (S-3): Cookie format must be "admin:<timestamp>" to match
    // verifyAdminSession() in route-guards.ts which checks `role !== 'admin'`.
    // Previously issued "authenticated:<timestamp>" which always failed verification.
    const sessionValue = `${COOKIE_ROLE}:${Date.now()}`;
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
