"use server"

import { getSupabaseServerAdmin } from "@/lib/supabase";

/**
 * PHASE 4.6.0: CONFIDENCE BURN-IN
 * Reinforces biological formulas with high-integrity field detections.
 */
export async function burnConfidenceToDB(label: string, score: number) {
    if (score < 0.90) return { success: false, reason: "Confidence too low for burn-in." };

    const supabase = getSupabaseServerAdmin();

    console.warn(`[Burn-in] Reinforcing formula for ${label} with score ${score}...`);

    const { data, error } = await supabase
        .from('biological_formulas')
        .upsert({
            target_signal: label,
            confidence_score: score,
            last_verified_at: new Date().toISOString(),
            status: 'MASTER_VERIFIED'
        }, { onConflict: 'target_signal' });

    if (error) {
        console.error("[Burn-in] Error updating formula:", error);
        return { success: false, error };
    }

    return { success: true, data };
}
