import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { z, parseAndValidateJson } from "@/lib/security/validation";
import { apiSuccess, apiError } from '@/lib/api-utils';

const SendOtpSchema = z.object({
    phone: z.string().min(10)
});

/**
 * JAYEONE OS - FIX BATCH 2: OTP LOGIN
 * Sends an OTP to the farmer's phone via Supabase Auth.
 */
export async function POST(req: NextRequest) {
    const validated = await parseAndValidateJson(req, SendOtpSchema);
    if ('response' in validated) return validated.response;

    const { phone } = validated.data;
    
    try {
        const { checkRateLimit } = require('@/lib/security/rate-limit');
        const { getClientIP } = require('@/lib/security/ip-utils');
        const ip = getClientIP(req);
        
        const [ipLimited, phoneLimited] = await Promise.all([
            checkRateLimit(ip, 'otp_send_ip', 5, 60 * 60 * 1000),
            checkRateLimit(`phone:${phone}`, 'otp_send_phone', 3, 10 * 60 * 1000)
        ]);
        
        if (ipLimited || phoneLimited) {
            return apiError('Too many OTP requests. Please wait before trying again.', 429);
        }
    } catch (e) {
        console.error('[OTP] Rate limit check failed:', e);
        // Fail open
    }
    const supabase = getSupabaseServerAdmin();

    const { error } = await supabase.auth.signInWithOtp({
        phone
    });

    if (error) {
        console.error(`[OTP] Failed to send OTP to ${phone}:`, error);
        return apiError(error.message, 400);
    }

    return apiSuccess({ message: "OTP sent successfully." });
}
