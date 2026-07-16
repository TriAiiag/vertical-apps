import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { z, parseAndValidateJson } from "@/lib/security/validation";
import crypto from "crypto";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireFarmerSession } from "@/lib/security/route-guards";

const SessionRequestSchema = z.object({
    farmer_id: z.string().min(1)
});

/**
 * JAYEONE OS - FIX BATCH 1: SIGNED SCAN SESSIONS
 * Issues a short-lived token (15 mins) that must be presented during the AI Arbiter scan.
 * This prevents replay attacks and ensures the scan is fresh and authenticated.
 */
export async function POST(req: NextRequest) {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    const validated = await parseAndValidateJson(req, SessionRequestSchema);
    if ('response' in validated) return validated.response;

    const { farmer_id } = validated.data;
    const supabase = getSupabaseServerAdmin();

    // 1. Verify farmer exists and is active
    const { data: farmer, error: farmerErr } = await supabase
        .from('farmers')
        .select('id, onboarding_completed')
        .eq('id', farmer_id)
        .single();

    if (farmerErr || !farmer) {
        console.error(`[Session] Farmer ${farmer_id} not found:`, farmerErr);
        return apiError("Farmer identity not found.", 404);
    }

    // 2. Generate short-lived token (32-byte hex)
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 15); // 15 minute window for capture + upload

    // 3. Persist session to the secure ledger
    const { error: sessionErr } = await supabase
        .from('scan_sessions')
        .insert({
            farmer_id,
            session_token: sessionToken,
            expires_at: expiresAt.toISOString(),
            metadata: {
                issued_at: new Date().toISOString(),
                ua: req.headers.get('user-agent')
            }
        });

    if (sessionErr) {
        console.error(`[Session] Failed to persist session for ${farmer_id}:`, sessionErr);
        return apiError("Secure session issuance failed.");
    }

    return apiSuccess({
        session_token: sessionToken,
        expires_at: expiresAt.toISOString()
    });
}
