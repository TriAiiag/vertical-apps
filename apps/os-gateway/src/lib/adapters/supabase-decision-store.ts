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
        const supabase = getSupabaseServerAdmin();
        const { data: farmer } = await supabase
            .from('farmers')
            .select('auto_list_products')
            .eq('id', farmerId)
            .single();

        if (farmer?.auto_list_products) {
            await supabase.from('products').upsert({
                farmer_id: farmerId,
                name: cropName,
                category: 'Vegetables',
                price_per_unit: 0,
                unit_type: 'kg',
                image: image,
                purity_score: confidence,
                arbiter_status: status,
                last_scan_at: new Date().toISOString(),
                is_active: true,
                acoustic_note: note,
                last_decision_id: decisionId
            }, { onConflict: 'farmer_id, name' });
        }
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
