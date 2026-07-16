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
