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

    const { phone, token, role } = validated.data;
    
    // 🛡️ Rate limit: Max 5 verification attempts per 5 minutes per IP & phone
    const isLimited = await checkRateLimit(ip, `otp_verify_${phone}`, 5, 300 * 1000);
    if (isLimited) {
        return apiError("Too many OTP verification attempts. Please wait 5 minutes.", 429);
    }

    const supabase = getSupabaseServerAdmin();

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

    const userId = data.user.id;
    const targetRole = role || 'farmer';

    // Ensure the user exists in the farmers table if farmer role
    const { data: farmer } = await supabase
        .from('farmers')
        .select('id')
        .eq('id', userId)
        .single();

    if (!farmer && targetRole === 'farmer') {
        const defaultName = `Farmer ${phone.slice(-4)}`;
        // Auto-provision a basic farmer profile and role in parallel
        await Promise.all([
            supabase.from('farmers').upsert({
                id: userId,
                user_id: userId,
                phone: phone,
                name: defaultName,
                is_verified: false,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            }, { onConflict: 'id' }),
            supabase.from('user_roles').upsert({
                user_id: userId,
                role: 'farmer'
            }, { onConflict: 'user_id' })
        ]);
    } else if (targetRole !== 'farmer') {
        await supabase.from('user_roles').upsert({
            user_id: userId,
            role: 'customer'
        }, { onConflict: 'user_id' });
    }

    return apiSuccess({
        session: {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_at: data.session.expires_at
        },
        farmer_id: userId
    });
}, { route: '/api/auth/otp/verify', method: 'POST' });
