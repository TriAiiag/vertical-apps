import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { z, parseAndValidateJson } from "@/lib/security/validation";
import { apiSuccess, apiError } from '@/lib/api-utils';

const VerifyOtpSchema = z.object({
    phone: z.string().min(10),
    token: z.string().min(6)
});

/**
 * JAYEONE OS - FIX BATCH 2: OTP LOGIN
 * Verifies an OTP and returns a Supabase Session.
 */
export async function POST(req: NextRequest) {
    const validated = await parseAndValidateJson(req, VerifyOtpSchema);
    if ('response' in validated) return validated.response;

    const { phone, token } = validated.data;
    const supabase = getSupabaseServerAdmin();

    const { data, error } = await supabase.auth.verifyOtp({
        phone,
        token,
        type: 'sms'
    });

    if (error || !data.session) {
        console.error(`[OTP] Failed to verify OTP for ${phone}:`, error);
        return apiError(error?.message || "Invalid OTP.", 401);
    }

    const userId = data.user.id;

    // Ensure the user exists in the farmers table
    const { data: farmer } = await supabase
        .from('farmers')
        .select('id')
        .eq('id', userId)
        .single();

    if (!farmer) {
        // Auto-provision a basic farmer profile
        await supabase.from('farmers').insert({
            id: userId,
            onboarding_completed: false,
            primary_crop: 'unknown',
            created_at: new Date().toISOString()
        });
        
        // Also ensure they have the farmer role in user_roles
        await supabase.from('user_roles').insert({
            user_id: userId,
            role: 'farmer'
        });
    }

    return apiSuccess({
        session: {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_at: data.session.expires_at
        },
        farmer_id: userId
    });
}
