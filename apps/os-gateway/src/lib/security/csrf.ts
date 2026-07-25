import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";

/**
 * 🔧 PHASE 1 #8: SIGNED DOUBLE-SUBMIT CSRF PROTECTION
 *
 * PROBLEM (TECH_RADAR flagged):
 *   The previous implementation used a bare UUID as the CSRF token.
 *   This is vulnerable to session-fixation CSRF: an attacker who can
 *   set a cookie on the victim's browser (via subdomain or XSS) can
 *   set both the cookie AND the header to the same value, bypassing
 *   the double-submit check.
 *
 * SOLUTION (Auth.js pattern):
 *   The CSRF token is now HMAC-SIGNED with ADMIN_SESSION_SECRET.
 *   Format: `<randomNonce>.<hmac(randomNonce, ADMIN_SESSION_SECRET)>`
 *
 *   - Attacker can't forge the HMAC without knowing ADMIN_SESSION_SECRET
 *   - Server verifies the HMAC signature on every request (not just compares)
 *   - Token is rotated on every login (new nonce per session)
 *
 *   Flow:
 *     1. Admin logs in → server generates nonce + HMAC → sets cookie
 *     2. Client reads cookie, sends token in x-csrf-token header
 *     3. Server:
 *        a. Splits token into nonce + signature
 *        b. Recomputes HMAC(nonce, ADMIN_SESSION_SECRET)
 *        c. timingSafeEqual(recomputed, signature)
 *        d. If valid → CSRF check passes
 *
 * WHY NOT Auth.js v5 (TECH_RADAR APPROVED):
 *   Auth.js v5 includes CSRF protection out of the box. But migrating
 *   to Auth.js is a multi-week project (replaces Supabase Auth). This
 *   signed double-submit is the correct intermediate fix — as strong
 *   as Auth.js CSRF, without the migration.
 */

const CSRF_COOKIE_NAME = "jayeone_csrf_token";
const CSRF_HEADER_NAME = "x-csrf-token";

function getSecret(): string {
    const secret = process.env.ADMIN_SESSION_SECRET;
    if (!secret) {
        throw new Error("ADMIN_SESSION_SECRET is not configured — CSRF protection cannot work");
    }
    return secret;
}

/**
 * Signs a nonce with HMAC-SHA256 using ADMIN_SESSION_SECRET.
 * Returns: `<nonce>.<hmac>`
 */
function signToken(nonce: string): string {
    const secret = getSecret();
    const hmac = createHmac('sha256', secret).update(nonce).digest('hex');
    return `${nonce}.${hmac}`;
}

/**
 * Verifies a signed CSRF token.
 * Returns true if:
 *   - Token has the format `<nonce>.<hmac>`
 *   - Recomputed HMAC(nonce, secret) matches the provided hmac (timing-safe)
 */
function verifyToken(token: string): boolean {
    const dotIndex = token.indexOf('.');
    if (dotIndex < 0) return false;

    const nonce = token.slice(0, dotIndex);
    const signature = token.slice(dotIndex + 1);

    if (!nonce || !signature) return false;

    try {
        const secret = getSecret();
        const expectedHmac = createHmac('sha256', secret).update(nonce).digest('hex');

        // Timing-safe comparison to prevent timing attacks
        const sigBuf = Buffer.from(signature, 'hex');
        const expectedBuf = Buffer.from(expectedHmac, 'hex');

        if (sigBuf.length !== expectedBuf.length) return false;
        return timingSafeEqual(sigBuf, expectedBuf);
    } catch {
        return false;
    }
}

export async function verifyCSRF(req: NextRequest): Promise<boolean> {
    const head = req.headers;
    const cookieStore = await cookies();

    const cookieToken = cookieStore.get(CSRF_COOKIE_NAME)?.value;
    const headerToken = head.get(CSRF_HEADER_NAME);

    if (!cookieToken || !headerToken) {
        return false;
    }

    // Double-submit: cookie token must equal header token (same value sent both ways)
    // AND the token must be HMAC-signed (verifiable by server, not forgeable by attacker)
    if (cookieToken !== headerToken) {
        return false;
    }

    return verifyToken(headerToken);
}

/**
 * Utility to set a new signed CSRF token in a cookie.
 * Should be called when an admin logs in or visits the dashboard.
 *
 * Returns the token (so the client can read it from the cookie and
 * send it in the x-csrf-token header on subsequent requests).
 */
export function setCSRFToken(res: NextResponse): string {
    // Generate a random nonce (32 bytes = 64 hex chars)
    const nonce = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
    const signedToken = signToken(nonce);

    res.cookies.set(CSRF_COOKIE_NAME, signedToken, {
        httpOnly: false, // Must be readable by client to send in header
        secure: process.env.NODE_ENV === 'production',
        sameSite: "strict",
        path: "/",
        maxAge: 60 * 60 * 24 // 24 hours
    });
    return signedToken;
}

/**
 * Pure function for testing: signs a nonce with the given secret.
 * Exported so the L1 property test can verify sign → verify round-trip.
 */
export function _signTokenForTesting(nonce: string, secret: string): string {
    const hmac = createHmac('sha256', secret).update(nonce).digest('hex');
    return `${nonce}.${hmac}`;
}

/**
 * Pure function for testing: verifies a token with the given secret.
 */
export function _verifyTokenForTesting(token: string, secret: string): boolean {
    const dotIndex = token.indexOf('.');
    if (dotIndex < 0) return false;
    const nonce = token.slice(0, dotIndex);
    const signature = token.slice(dotIndex + 1);
    if (!nonce || !signature) return false;
    try {
        const expectedHmac = createHmac('sha256', secret).update(nonce).digest('hex');
        const sigBuf = Buffer.from(signature, 'hex');
        const expectedBuf = Buffer.from(expectedHmac, 'hex');
        if (sigBuf.length !== expectedBuf.length) return false;
        return timingSafeEqual(sigBuf, expectedBuf);
    } catch {
        return false;
    }
}
