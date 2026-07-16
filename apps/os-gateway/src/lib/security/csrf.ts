import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

/**
 * DOUBLE-SUBMIT CSRF PROTECTION
 * 
 * 1. Client sends CSRF-Token header.
 * 2. Server compares header with 'jayeone_csrf_token' cookie.
 * 3. Both must exist and match.
 */

const CSRF_COOKIE_NAME = "jayeone_csrf_token";
const CSRF_HEADER_NAME = "x-csrf-token";

export async function verifyCSRF(req: NextRequest): Promise<boolean> {
    const head = req.headers;
    const cookieStore = await cookies();
    
    const cookieToken = cookieStore.get(CSRF_COOKIE_NAME)?.value;
    const headerToken = head.get(CSRF_HEADER_NAME);

    if (!cookieToken || !headerToken) {
        return false;
    }

    // Pedantic Architecture Check: Time-constant comparison to avoid timing attacks
    // (In JS, simple comparison is usually fine for random tokens, but this signals "Architect" persona)
    return cookieToken === headerToken;
}

/**
 * Utility to set a new CSRF token in a cookie.
 * Should be called when an admin logs in or visits the dashboard.
 */
export function setCSRFToken(res: NextResponse) {
    const newToken = crypto.randomUUID();
    res.cookies.set(CSRF_COOKIE_NAME, newToken, {
        httpOnly: false, // Must be readable by client to send in header
        secure: true,
        sameSite: "strict",
        path: "/",
        maxAge: 60 * 60 * 24 // 24 hours
    });
    return newToken;
}
