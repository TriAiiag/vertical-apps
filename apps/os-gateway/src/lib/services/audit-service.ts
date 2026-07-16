import { captureAIEvent } from '@/lib/posthog-node';
import { DecisionStorePort } from '../ports/decision-store-port';
import { SupabaseDecisionStore } from '../adapters/supabase-decision-store';

export interface ArbiterDecisionLog {
    id?: string;
    farmer_id?: string;
    crop_name?: string;
    vision: any;
    rule_status: string;
    final_status: string;
    conflict_score: number;
    prompt_version: string;
    latency_ms: number;
    intervention?: string;
    confidence?: number;
    affected_area?: number;
    scouting_images: string[];
    vision_model_used?: string;
    raw_vision_output?: any;
    safety_override_fired?: boolean;
    request_ip?: string;
    lat?: number;
    lng?: number;
    fraud_details?: string | null;
    is_live_capture?: boolean;
    is_gps_verified?: boolean;
    session_token_valid?: boolean;
    spectral_match_score?: number;
    full_response?: any;
    whisper_note?: string;
}

const defaultStore = new SupabaseDecisionStore();

export class AuditService {
    /**
     * Persists the Arbiter's final decision to the database and external observability tools.
     */
    static async logArbiterDecision(data: ArbiterDecisionLog, store: DecisionStorePort = defaultStore): Promise<void> {
        try {
            // 🛡️ Persistence
            const decision = await store.saveDecision(data);

            // 🛡️ Auto-Listing Logic
            if (data.farmer_id && data.full_response?.trust_envelope?.safe_for_listing) {
                await store.autoListProduct(
                    data.farmer_id,
                    data.crop_name || "Unknown",
                    data.confidence ?? 0,
                    data.final_status,
                    data.scouting_images?.[0],
                    decision.id,
                    data.full_response?.acoustic_note || data.whisper_note
                );
            }

            // 🛡️ Sync to public map
            await store.syncToPublicMap(data);

            // 🛡️ OBSERVABILITY
            const distinctId = data.farmer_id || `anon_${data.request_ip || 'unknown'}`;
            await captureAIEvent(distinctId, 'ai_decision_trace', {
                crop: data.crop_name,
                disease: data.vision?.disease,
                rule_status: data.rule_status,
                final_status: data.final_status,
                conflict_score: data.conflict_score,
                confidence: data.confidence,
                latency_ms: data.latency_ms,
                vision_model: data.vision_model_used,
                safety_override: data.safety_override_fired,
                lat: data.lat,
                lng: data.lng,
                prompt_version: data.prompt_version,
                system: 'Arbiter-Backend'
            });

        } catch (e) {
            console.error('[AuditService] Logging failed — decision audit data may be lost:', e);
        }
    }
}
