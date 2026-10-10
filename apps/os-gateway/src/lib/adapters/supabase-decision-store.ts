import { getSupabaseServerAdmin } from "@/lib/supabase";
import { DecisionStorePort } from "../ports/decision-store-port";
import { ArbiterDecisionLog } from "../services/audit-service";

export class SupabaseDecisionStore implements DecisionStorePort {
    async saveDecision(data: ArbiterDecisionLog): Promise<any> {
        const supabase = getSupabaseServerAdmin();
        const { data: decision, error } = await supabase.from('arbiter_decisions').insert({
            id:             data.id ?? null,
            farmer_id:      data.farmer_id ?? null,
            crop_name:      data.crop_name ?? null,
            disease:        data.vision?.disease,
            pattern_type:   data.vision?.pattern_type,
            rule_status:    data.rule_status,
            final_status:   data.final_status,
            confidence:     data.confidence ?? 0,
            affected_area_pct: data.affected_area ?? 0,
            conflict_score: data.conflict_score,
            intervention:   data.intervention ?? null,
            prompt_version: data.prompt_version,
            latency_ms:     data.latency_ms,
            scouting_images: data.scouting_images ?? [],
            vision_model_used: data.vision_model_used ?? null,
            raw_vision_output: data.raw_vision_output ?? null,
            safety_override_fired: data.safety_override_fired ?? false,
            request_ip: data.request_ip ?? null,
            location_lat: data.lat ?? null,
            location_lng: data.lng ?? null,
            fraud_details:  data.fraud_details ?? null,
            is_gps_verified: data.is_gps_verified ?? true,
            session_token_valid: data.session_token_valid ?? true,
            spectral_match_score: data.spectral_match_score ?? 1.0,
            is_live_capture: data.is_live_capture ?? true,
            full_response:  data.full_response ?? null,
            whisper_note:   data.whisper_note ?? null,
            quality_flag: (data.confidence && data.confidence < 50) ? 'low' : 'high',
            created_at:     new Date().toISOString()
        }).select().single();

        if (error) throw error;
        return decision;
    }

    async autoListProduct(farmerId: string, cropName: string, confidence: number, status: string, image: string, decisionId: string, note?: string): Promise<void> {
        // Truth Pass (issue #103, Batch A): the auto-list path is CLOSED.
        //
        // Why: this function carried no price, so it upserted live rows at
        // price_per_unit = 0 (is_active: true) whenever an arbiter decision
        // landed for an auto-list farmer — a production catalog-pollution
        // generator. The repo schema's CHECK (price_per_unit > 0) would have
        // rejected it; the manually-applied prod DDL has no such CHECK
        // (supabase_storefront_schema.sql), so the rows really went live.
        //
        // Honest behavior until farmers can set a price at scan time: DO NOT
        // publish. The decision itself is still persisted by saveDecision();
        // the farmer lists the crop with a real price through their listing
        // flow. To re-enable auto-listing, thread a farmer-supplied price
        // into this call and gate on it being > 0.
        console.warn(
            '[DecisionStore] autoListProduct skipped (truth pass): no honest price available for',
            cropName, '— farmer lists it with a price via their flow.'
        );
        void farmerId; void confidence; void status; void image; void decisionId; void note;
    }

    async syncToPublicMap(data: ArbiterDecisionLog): Promise<void> {
        const supabase = getSupabaseServerAdmin();
        await supabase.from('disease_detections').insert({
            farmer_id:      data.farmer_id ?? null,
            crop:           data.crop_name ?? "Unknown",
            disease:        data.vision?.disease,
            confidence:     data.confidence ?? 0,
            image_url:      data.scouting_images?.[0] || null,
            image_urls:     data.scouting_images ?? [],
            lat:            data.lat || null, 
            lng:            data.lng || null,
            affected_area_pct: data.affected_area ?? null,
            model_used:     data.vision_model_used || 'arbiter-synthesis'
        });
    }
}
