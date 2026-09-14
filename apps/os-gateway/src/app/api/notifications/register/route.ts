import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireUserSession } from "@/lib/security/route-guards";
import { checkRateLimit } from "@/lib/security/rate-limit";

/**
 * POST /api/notifications/register — FCM device-token registration (M-5).
 *
 * Security contract (debate-approved O6/D3/D4):
 *   - `requireUserSession` (route-guards.ts:270): cookie session or bearer
 *     token; the server resolves the user, the CLIENT NEVER SENDS user_id.
 *   - Rate limit: 5 registrations per user per hour (checkRateLimit on the
 *     verified user id — not the IP — so one NAT'd household cannot lock
 *     out a village).
 *   - Token shape validated here AND inside sync_fcm_token (defense in
 *     depth: the RPC is service-role callable, so this route is the only
 *     place untrusted input enters).
 *   - NEW-1: guests cannot reach this route — no session, no registration.
 */

const TOKEN_MIN = 100;
const TOKEN_MAX = 512;
const TOKEN_PATTERN = /^[A-Za-z0-9_:\/-]+$/; // FCM tokens are base64url-ish
const PLATFORMS = new Set(['android', 'ios', 'web']);

export async function POST(req: NextRequest) {
    try {
        // 1. Auth — verified session only. 401 for guests (T4 tripwire).
        const auth = await requireUserSession(req);
        if (auth instanceof NextResponse) return auth;
        const userId = auth.user.id;

        // 2. Rate limit — 5/user/hour on the VERIFIED identity.
        const isLimited = await checkRateLimit(userId, 'fcm_register', 5, 60 * 60 * 1000);
        if (isLimited) {
            return NextResponse.json(
                { success: false, error: 'Too many registrations. Try again later.' },
                { status: 429 }
            );
        }

        // 3. Payload validation.
        let body: { token?: unknown; platform?: unknown };
        try {
            body = await req.json();
        } catch {
            return NextResponse.json(
                { success: false, error: 'Invalid JSON body.' },
                { status: 400 }
            );
        }

        const { token, platform } = body;
        if (typeof token !== 'string'
            || token.length < TOKEN_MIN
            || token.length > TOKEN_MAX
            || !TOKEN_PATTERN.test(token)) {
            return NextResponse.json(
                { success: false, error: 'Invalid FCM token.' },
                { status: 400 }
            );
        }
        const clientPlatform = typeof platform === 'string' && PLATFORMS.has(platform)
            ? platform
            : 'web';

        // 4. Upsert via service-role RPC — user_id comes from the session
        //    above, never from the request body (O6). UNIQUE(token) makes
        //    re-registration idempotent and rebinds ownership on device
        //    handover; last_seen_at refreshes as a heartbeat.
        const supabase = getSupabaseServerAdmin();
        const { error } = await supabase.rpc('sync_fcm_token', {
            p_user_id: userId,
            p_token: token,
            p_platform: clientPlatform,
        });

        if (error) {
            console.error('[FCM Register] sync_fcm_token RPC failed:', error.message);
            return NextResponse.json(
                { success: false, error: 'Registration failed.' },
                { status: 500 }
            );
        }

        return NextResponse.json({ success: true, platform: clientPlatform });
    } catch (e) {
        console.error('[FCM Register] unexpected error:', e);
        return NextResponse.json(
            { success: false, error: 'Internal server error.' },
            { status: 500 }
        );
    }
}
