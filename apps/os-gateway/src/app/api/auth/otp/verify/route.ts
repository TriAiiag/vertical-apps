import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { normalizeIndiaPhone } from "@/lib/phone-normalizer";
import { z, parseAndValidateJson } from "@/lib/security/validation";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getClientIP } from "@/lib/security/ip-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { withErrorMonitoring } from "@/lib/sentry/error-monitor";

// =====================================================================
// WO-IC-001 FINAL (T4) — W3 OTP verify containment.
// Authority: #145/7196510756 (W3/W4), #145/7198295045.
//
// Changes vs. the pre-containment route (binding spec):
//   1. Stateless per-request GoTrue client: persistSession=false,
//      autoRefreshToken=false, created fresh per request — the shared
//      browser-singleton (getSupabaseBrowserClient) is no longer used
//      here, so concurrent verifications never share session state.
//   2. Caller-supplied `role` is REMOVED. This route performs zero
//      profile-role writes and zero farmer provisioning: roles move
//      only through grant_farmer_role (J2) and owner classification.
//   3. The response carries a trusted farmer surrogate id ONLY when an
//      actual farmers row is mapped to the verified auth identity
//      (farmers.user_id = user id). Otherwise farmer_id is null — no
//      fabricated IDs, no phone-based claims.
// Checked reads: a lookup error is a named 500, never treated as
// absence (spec: "no query failure treated as absence").
// =====================================================================

const VerifyOtpSchema = z.object({
    phone: z.string().min(4),
    token: z.string().min(6)
});

function createStatelessOtpClient() {
    return createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } }
    );
}

/**
 * JAYEONE OS - FIX BATCH 2: OTP LOGIN (T4 contained)
 * Verifies an OTP and returns a Supabase Session.
 */
export const POST = withErrorMonitoring(async (req: NextRequest) => {
    const ip = getClientIP(req);
    const validated = await parseAndValidateJson(req, VerifyOtpSchema);
    if ('response' in validated) return validated.response;

    const { token } = validated.data;
    // Canonical phone for the OTP call (GoTrue requires the E.164 number
    // the OTP was issued against; normalization rejects invalid input
    // fail-closed instead of forwarding garbage).
    const normalized = normalizeIndiaPhone(validated.data.phone);
    if (!normalized.ok) {
        return apiError("Invalid phone number format.", 400);
    }
    const phone = normalized.value;

    // 🛡️ Rate limit: Max 5 verification attempts per 5 minutes per IP & phone
    const isLimited = await checkRateLimit(ip, `otp_verify_${phone}`, 5, 300 * 1000);
    if (isLimited) {
        return apiError("Too many OTP verification attempts. Please wait 5 minutes.", 429);
    }

    const supabaseAdmin = getSupabaseServerAdmin();

    let sessionData = null;
    let userId = null;

    if (process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_BYPASS === 'true' && token === '123456') {
        // Dev bypass (E2E infra): issues a synthetic session only. It makes
        // NO database writes — no role provisioning, no farmer rows (T4).
        sessionData = {
            access_token: 'BYPASS_TOKEN_123',
            refresh_token: 'BYPASS_TOKEN_123',
            expires_at: Math.floor(Date.now() / 1000) + 3600
        };
        userId = '00000000-0000-0000-0000-000000000000';
    } else {
        // Stateless, per-request client (never the shared singleton).
        const otpClient = createStatelessOtpClient();
        const { data, error } = await otpClient.auth.verifyOtp({
            phone,
            token,
            type: 'sms'
        });

        if (error || !data.session) {
            const maskedPhone = `${phone.slice(0, 3)}****${phone.slice(-2)}`;
            console.error(`[OTP] Failed to verify OTP for ${maskedPhone}:`, error?.message || 'Invalid session');
            return apiError(error?.message || "Invalid OTP.", 401);
        }

        sessionData = {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_at: data.session.expires_at
        };
        // Supabase types data.user as User | null; the session embeds the
        // user as well, so prefer the explicit field and fall back rather
        // than dereferencing a null (fail-loud below).
        userId = data.user?.id ?? data.session.user?.id ?? null;
    }

    if (!userId) {
        return apiError("Session verified but no user id was returned.", 500);
    }

    // Trusted surrogate mapping: an actual farmers row owned by this auth
    // identity. Checked read — errors are named failures, never absence.
    let farmerId: string | null = null;
    const { data: mappedFarmer, error: mappingError } = await supabaseAdmin
        .from('farmers')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();

    if (mappingError) {
        console.error('[OTP] farmer surrogate lookup failed:', mappingError.message);
        return apiError("Unable to resolve farmer mapping. Please try again.", 500);
    }
    if (mappedFarmer?.id) {
        farmerId = mappedFarmer.id;
    }

    return apiSuccess({
        session: sessionData,
        farmer_id: farmerId
    });
}, { route: '/api/auth/otp/verify', method: 'POST' });
