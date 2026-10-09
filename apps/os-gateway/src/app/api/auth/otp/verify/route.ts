import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { z, parseAndValidateJson } from "@/lib/security/validation";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getClientIP } from "@/lib/security/ip-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { withErrorMonitoring } from "@/lib/sentry/error-monitor";

const VerifyOtpSchema = z.object({
    phone: z.string().min(10),
    token: z.string().min(6),
    role: z.enum(['farmer', 'customer']).optional()
});

/**
 * JAYEONE OS - FIX BATCH 2: OTP LOGIN
 * Verifies an OTP and returns a Supabase Session.
 */
export const POST = withErrorMonitoring(async (req: NextRequest) => {
    const ip = getClientIP(req);
    const validated = await parseAndValidateJson(req, VerifyOtpSchema);
    if ('response' in validated) return validated.response;

    const { token, role } = validated.data;
    const phone = validated.data.phone.replace(/[\s-]/g, '');
    
    // 🛡️ Rate limit: Max 5 verification attempts per 5 minutes per IP & phone
    const isLimited = await checkRateLimit(ip, `otp_verify_${phone}`, 5, 300 * 1000);
    if (isLimited) {
        return apiError("Too many OTP verification attempts. Please wait 5 minutes.", 429);
    }

    // MUST use the Anon client for client-facing auth flows to generate the correct session
    const { getSupabaseBrowserClient } = await import("@/lib/supabase");
    const supabase = getSupabaseBrowserClient();
    const supabaseAdmin = getSupabaseServerAdmin(); // Kept for the DB upsert below

    let sessionData = null;
    let userId = null;

    if (process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_BYPASS === 'true' && token === '123456') {
        sessionData = {
            access_token: 'BYPASS_TOKEN_123',
            refresh_token: 'BYPASS_TOKEN_123',
            expires_at: Math.floor(Date.now() / 1000) + 3600
        };
        userId = '00000000-0000-0000-0000-000000000000';
    } else {
        const { data, error } = await supabase.auth.verifyOtp({
            phone,
            token,
            type: 'sms'
        });

        if (error || !data.session) {
            const maskedPhone = phone.length > 5 
                ? `${phone.slice(0, 3)}****${phone.slice(-2)}` 
                : '****';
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
        // than dereferencing a null (tsc TS18047 fix; fail-loud below).
        userId = data.user?.id ?? data.session.user?.id ?? null;
    }

    if (!userId) {
        return apiError("Session verified but no user id was returned.", 500);
    }
    const targetRole = role || 'farmer';

    // R2-5 symmetry: the dev-bypass else-branch below must fire only under
    // the SAME triple gate that issues the bypass session. Otherwise, in dev
    // with the flag OFF, a real OTP that happens to equal '123456' would be
    // routed into the bypass upsert (display_name 'Dev Bypass') and skip
    // farmer provisioning.
    if (process.env.NODE_ENV !== 'development' || token !== '123456' || process.env.ENABLE_DEV_BYPASS !== 'true') {
        // Ensure the user exists in the farmers table if farmer role
        const { data: farmer } = await supabaseAdmin
            .from('farmers')
            .select('id')
            .eq('id', userId)
            .single();

        if (!farmer && targetRole === 'farmer') {
            const defaultName = `Farmer ${phone.slice(-4)}`;
            await supabaseAdmin.from('farmers').upsert({
                id: userId, user_id: userId, phone: phone, name: defaultName,
                is_verified: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString()
            }, { onConflict: 'id' });
        }

        // F22 fix (Brief 1, Option A on #74): single role authority.
        // The guards (with-auth.ts withFarmerAuth/withCustomerAuth and
        // route-guards.ts requireRole) read profiles.role, but this route
        // previously upserted a phantom roles table that no migration in
        // the repo ever creates (absent on live) — so every role-gated
        // route 403'd even after a successful login. Login now GUARANTEES
        // the guard's read: idempotent upsert of profiles.role on every
        // production verify (self-heals legacy rows with missing roles).
        // Service-role write: auth.uid() is NULL so the
        // preserve_profile_role trigger does not block this path.
        await supabaseAdmin.from('profiles').upsert({
            id: userId,
            role: targetRole
        }, { onConflict: 'id' });
    } else {
        // Dev bypass: keep the same guarantee for the bypass identity so
        // E2E can exercise role-gated routes (NODE_ENV=development only).
        await supabaseAdmin.from('profiles').upsert({
            id: userId,
            role: targetRole,
            display_name: 'Dev Bypass'
        }, { onConflict: 'id' });
    }

    return apiSuccess({
        session: sessionData,
        farmer_id: userId
    });
}, { route: '/api/auth/otp/verify', method: 'POST' });
