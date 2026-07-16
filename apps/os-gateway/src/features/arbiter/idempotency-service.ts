import { getSupabaseServerAdmin } from '@/lib/supabase';
import { ArbiterResponse } from '@jayeone/shared-logic';
import { SynthesisService } from './synthesis-service';

export class IdempotencyService {
    /**
     * Checks if a decision already exists for the given sync_id.
     * Returns the cached response if found, otherwise null.
     */
    static async getCachedDecision(
        sync_id: string,
        commercePreFlightOk: boolean
    ): Promise<any | null> {
        const supabase = getSupabaseServerAdmin();
        const { data: existing } = await supabase
            .from('arbiter_decisions')
            .select('*, full_response')
            .eq('id', sync_id)
            .single();
        
        if (existing) {
            if (existing.full_response) {
                return existing.full_response;
            }

            // Fallback for older scans without full_response column
            const cachedResponse: ArbiterResponse = {
                id: sync_id,
                disease: existing.disease,
                final_diagnosis: existing.disease,
                pattern_type: existing.pattern_type,
                affected_area_pct: existing.affected_area_pct,
                status: existing.final_status,
                rule_engine_status: existing.rule_status,
                confidence: existing.confidence,
                prompt_version: existing.prompt_version,
                farmer_message: "Retrieving verified result from secure ledger.",
                latency_ms: 0, 
            };
            
            return SynthesisService.applyTrustEnvelope(
                cachedResponse, 
                commercePreFlightOk, 
                0, 
                sync_id, 
                existing.fraud_details, 
                existing.is_gps_verified, 
                existing.is_live_capture
            );
        }

        return null;
    }
}
