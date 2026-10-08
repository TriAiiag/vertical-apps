import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { z, parseAndValidateJson } from "@/lib/security/validation";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';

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

    // Strip spaces and dashes so it strictly matches E.164 (+919381755502)
    // This ensures it hits the Supabase Test OTP sandbox and bypasses the fake Twilio keys
    const phone = validated.data.phone.replace(/[\s-]/g, '');
    
    try {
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
    // MUST use the Anon client for client-facing auth flows like OTP, 
    // because the Service Role key causes 401 Unauthorized / Unregistered API Key errors on signInWithOtp.
    const { getSupabaseBrowserClient } = await import("@/lib/supabase");
    const supabase = getSupabaseBrowserClient();

    if (process.env.NODE_ENV === 'development') {
        return apiSuccess({ message: "OTP sent successfully (Bypass)." });
    }

    const { error } = await supabase.auth.signInWithOtp({
        phone
    });

    if (error) {
        console.error(`[OTP] Failed to send OTP to ${phone}:`, error);
        return apiError(error.message, 400);
    }

    return apiSuccess({ message: "OTP sent successfully." });
}
