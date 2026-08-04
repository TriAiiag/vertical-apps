import { withRetry } from '../ai-utils';

import { ARBITER_THRESHOLDS } from '@/lib/config/arbiter-thresholds';
import { escalationManager, EscalationRequest, EscalationResult } from './escalation-manager';
import { captureAIEvent } from '@/lib/posthog-node';
import { genAI, directAnthropicFetch, directGroqFetch } from '@/lib/ai/ai-clients';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { getRegionalContext } from '@/lib/geo/region-routing';
import { MODEL_CONFIG } from '../model-config';
import { getFormattedPrompt } from '../prompt-registry';

// 🛡️ Startup Guard: Ensure critical AI keys are present
if (!process.env.GEMINI_API_KEY) {
    console.error("❌ [EnsembleRouter] CRITICAL ERROR: GEMINI_API_KEY is missing from environment variables.");
}

/**
 * PHASE 4.10.1: SOVEREIGN ENSEMBLE ROUTER (The "Judge")
 * 
 * Strategy: Mixture of Experts (MoE) with an 85% Confidence Gate.
 * This class simulates the Gemma 2B router running on the ASUS TUF Node or Android APK.
 * It queries three distinct, ultra-small specialist models and merges their intelligence.
 */

export interface ExpertOpinion {
    modelId: 'pathologist' | 'botanist' | 'geologist';
    confidence: number;
    diagnosis: string;
    signals: string[];
    severity?: string;
    affected_area_pct?: number;
}

export interface EnsembleSynthesis {
    status: "SOVEREIGN_VERIFIED" | "INCONCLUSIVE" | "AWAITING_CLOUD_SYNC";
    confidence: number;
    data?: {
        disease: string;
        vitality: string;
        soil: string;
        severity?: string;
        affected_area_pct?: number;
    };
    reasoning?: string;
    escalationDetails?: EscalationResult;
}

export class SovereignEnsembleRouter {
    // 🛡️ WAVE 4: 85% Confidence Gate (Requested by User)
    // If score >= 85%, use local/cheap expert. If < 85%, escalate to Inference Ladder.
    public readonly ZERO_ERROR_THRESHOLD = ARBITER_THRESHOLDS.DISEASE_CONFIDENCE_GATE;

    /**
     * Orchestrates the 3 Specialists and synthesizes the result.
     * @param visualFeatures The extracted frames/tensor data from the Smart Cam
     * @param gps Optional GPS coordinates for regional AI context
     * @param farmerId Optional farmer identifying for telemetry
     * @param cropNames Optional array of crops detected in a multi-crop scan
     */
    public async routeInference(visualFeatures: any, gps?: { lat: number, lng: number } | null, farmerId?: string, cropNames: string[] = []): Promise<EnsembleSynthesis> {
        console.warn(`🚀 [Ensemble-Router] Initializing Council Pulse for ${cropNames.length > 0 ? cropNames.join(", ") : 'Single-Crop'} scan...`);
        const startTime = Date.now();

        // 🌎 Dynamic Geolocation Resolution (Pillar 2 Hardening)
        let resolvedGps = gps;
        const isGpsValid = gps && Math.abs(gps.lat) > 0.1 && Math.abs(gps.lng) > 0.1;

        if (!isGpsValid && farmerId && farmerId !== 'unregistered' && farmerId !== 'anon_edge_node') {
            try {
                const supabase = getSupabaseServerAdmin();
                const { data: farmer } = await supabase
                    .from('farmers')
                    .select('lat, lng')
                    .eq('id', farmerId)
                    .single();

                if (farmer && farmer.lat && farmer.lng) {
                    resolvedGps = { lat: Number(farmer.lat), lng: Number(farmer.lng) };
                    console.warn(`🛰️ [Ensemble-Router] Geolocation fallback resolved via database for farmer ${farmerId}: (${resolvedGps.lat}, ${resolvedGps.lng})`);
                }
            } catch (e) {
                console.error(`[Ensemble-Router] Failed to query farmer default location:`, e);
            }
        }

        // Default fallback to Narpala if coordinates are still missing or invalid
        if (!resolvedGps || Math.abs(resolvedGps.lat) < 0.1 || Math.abs(resolvedGps.lng) < 0.1) {
            resolvedGps = { lat: 14.6819, lng: 77.8963 };
            console.warn(`🛰️ [Ensemble-Router] Geolocation default fallback to Narpala active: (14.6819, 77.8963).`);
        }

        // Inject resolved GPS coordinates into visualFeatures context for Botanist and Geologist experts
        visualFeatures.gps = resolvedGps;

        // Parallel execution across the specialists (Zero-Latency execution on Edge)
        const [pathologist, botanist, geologist] = await Promise.all([
            this.queryPathologist(visualFeatures, cropNames),
            this.queryBotanist(visualFeatures, cropNames),
            this.queryGeologist(visualFeatures)
        ]);

        console.warn(`[Ensemble-Router] 🧬 Pathologist: ${pathologist.diagnosis} (${Math.round(pathologist.confidence * 100)}%)`);
        console.warn(`[Ensemble-Router] 🌿 Botanist: ${botanist.diagnosis} (${Math.round(botanist.confidence * 100)}%)`);
        console.warn(`[Ensemble-Router] 🪨 Geologist: ${geologist.diagnosis} (${Math.round(geologist.confidence * 100)}%)`);

        // ⚖️ Weighted Logic: Synthesize the final score using conflict penalties
        const finalScore = this.calculateWeightedConfidence(pathologist, botanist, geologist);

        let synthesis: EnsembleSynthesis;

        if (finalScore < this.ZERO_ERROR_THRESHOLD) {
            console.warn(`[Ensemble-Router] ⚠️ Final Confidence at ${Math.round(finalScore * 100)}%. Threshold is 85%. Initiating Inference Ladder.`);

            // Construct the Escalation Request (The Text-Bottleneck payload)
            const request: EscalationRequest = {
                edgeState: {
                    diseaseFeatures: pathologist.signals,
                    soilFeatures: geologist.signals,
                    confidence: finalScore
                },
                timestamp: Date.now(),
                gps: resolvedGps
            };

            const escalationResult = await escalationManager.escalate(request);

            synthesis = {
                status: escalationResult.isOfflineQueued ? "AWAITING_CLOUD_SYNC" : (escalationResult.tierReachingConsensus === 'TIER_5_FOUNDER' ? "INCONCLUSIVE" : "SOVEREIGN_VERIFIED"),
                confidence: escalationResult.confidence,
                reasoning: `Escalated to Inference Ladder. Reached consensus at ${escalationResult.tierReachingConsensus}.`,
                escalationDetails: escalationResult
            };
        } else {
            console.warn(`[Ensemble-Router] ✅ Verification Successful (${Math.round(finalScore * 100)}%). Minting Sovereign Analysis.`);

            synthesis = {
                status: "SOVEREIGN_VERIFIED",
                confidence: finalScore,
                data: {
                    disease: pathologist.diagnosis,
                    vitality: botanist.diagnosis,
                    soil: geologist.diagnosis,
                    severity: pathologist.severity || 'low',
                    affected_area_pct: pathologist.affected_area_pct || 5
                }
            };
        }

        // 🛡️ OBSERVABILITY HARDENING: Capture council-pulse trace
        const distinctId = farmerId || 'anon_edge_node';
        captureAIEvent(distinctId, 'council_pulse_trace', {
            pathologist_diagnosis: pathologist.diagnosis,
            pathologist_confidence: pathologist.confidence,
            botanist_diagnosis: botanist.diagnosis,
            botanist_confidence: botanist.confidence,
            geologist_diagnosis: geologist.diagnosis,
            geologist_confidence: geologist.confidence,
            final_weighted_confidence: finalScore,
            status: synthesis.status,
            latency_ms: Date.now() - startTime,
            is_escalated: finalScore < this.ZERO_ERROR_THRESHOLD,
            system: 'EnsembleRouter-Edge'
        }).catch(e => console.warn('[Ensemble-Router] Telemetry failed:', e));

        return synthesis;
    }

    /**
     * Mathematically penalizes the overall confidence if the experts disagree.
     */
    private calculateWeightedConfidence(p: ExpertOpinion, b: ExpertOpinion, g: ExpertOpinion): number {
        let conflictPenalty = 0;

        // Example Conflict Rule: If the Pathologist detects severe disease, 
        // but the Botanist claims "High Vigour", this is a logical paradox.
        if (p.diagnosis !== "Healthy" && b.confidence > ARBITER_THRESHOLDS.VISION_BATCH_GATE && b.signals.includes("High Vigour")) {
            console.warn(`[Ensemble-Router] ❌ Logical Paradox detected between Pathologist and Botanist. Applying 20% penalty.`);
            conflictPenalty = 0.20;
        }

        // Average of the specialists minus the conflict penalty
        const baseAverage = (p.confidence + b.confidence + g.confidence) / 3;

        // 🛡️ WAVE 4: Intercropping Conflict Audit
        // If multiple crops are present, penalize confidence if the diagnosis is ambiguous
        if (p.signals.some(s => s.toLowerCase().includes("multiple crops detected"))) {
            console.warn(`[Ensemble-Router] ⚖️ Multi-Crop overlap detected. Applying 10% uncertainty penalty for intercropping.`);
            conflictPenalty += 0.10;
        }

        return Math.max(0, baseAverage - conflictPenalty);
    }

    // ------------------------------------------------------------------------
    // REAL-WORLD SPECIALIST HOOKS
    // ------------------------------------------------------------------------

    private async queryPathologist(feat: any, cropNames: string[]): Promise<ExpertOpinion> {
        try {
            // Check if API key is present before calling
            if (!process.env.GEMINI_API_KEY) {
                throw new Error("GEMINI_API_KEY is missing from environment.");
            }

            const parts: any[] = [];
            
            if (feat.imageBase64) {
                const match = feat.imageBase64.match(/^data:([^;]+);base64,(.+)$/);
                if (match) {
                    parts.push({
                        inlineData: {
                            data: match[2],
                            mimeType: match[1]
                        }
                    });
                } else {
                    parts.push({
                        inlineData: {
                            data: feat.imageBase64,
                            mimeType: "image/jpeg"
                        }
                    });
                }
            }

            const promptTemplate = getFormattedPrompt("PLANT_PATHOLOGIST", {
                region: "South Indian",
                crop: cropNames.length > 0 ? cropNames.join(", ") : 'crops'
            });
            const prompt = `${promptTemplate}
            Return a JSON object only. The JSON must match this structure exactly:
            {
              "confidence": number (0.0 to 1.0, representing the confidence of your pathology diagnosis),
              "diagnosis": string (either "Healthy" or the specific disease name like "Early Blight"),
              "signals": string[] (up to 3 specific visual symptoms identified on the leaves),
              "severity": string (must be "low", "medium", or "high"),
              "affected_area_pct": number (0 to 100)
            }`;
            parts.push(prompt);

            const model = genAI.getGenerativeModel({ 
                model: MODEL_CONFIG.GEMINI_PRIMARY,
                generationConfig: { responseMimeType: "application/json" }
            });

            // Call model with transient retry mechanism
            const response = await withRetry(() => model.generateContent(parts));
            const text = response.response.text();
            const cleanText = text.replace(/```json|```/g, '').trim();
            const parsed = JSON.parse(cleanText);

            return {
                modelId: 'pathologist',
                confidence: typeof parsed.confidence === 'number' ? parsed.confidence : ARBITER_THRESHOLDS.VISION_BATCH_GATE,
                diagnosis: parsed.diagnosis || "Healthy",
                signals: Array.isArray(parsed.signals) ? parsed.signals : ["Visual scan completed"],
                severity: parsed.severity || "low",
                affected_area_pct: typeof parsed.affected_area_pct === 'number' ? parsed.affected_area_pct : 0
            };
        } catch (err) {
            console.error("[EnsembleRouter] Pathologist specialist failed, returning safe low-confidence default:", err);
            return { 
                modelId: 'pathologist', 
                confidence: 0.20, 
                diagnosis: "Diagnosis Inconclusive", 
                signals: ["Inference Failed"], 
                severity: "medium", 
                affected_area_pct: 10 
            };
        }
    }

    private async queryBotanist(feat: any, cropNames: string[]): Promise<ExpertOpinion> {
        try {
            const climate = await (feat.climate instanceof Promise ? feat.climate : Promise.resolve(feat.climate));

            // 🌎 Step 1: Resolve Region & Language from GPS
            const gps = feat.gps || { lat: 14.6819, lng: 77.8963 };
            const region = getRegionalContext(gps.lat, gps.lng);

            // Claude excels at reasoning over structured context
            const context = {
                crop: feat.crop_name,
                weather: climate,
                planting_date: feat.farmer_profile?.planting_date,
                symptoms: feat.voiceNotes,
                region: region.region,
                language: region.primaryLanguage
            };

            const promptTemplate = getFormattedPrompt("BOTANIST", {
                region: region.region,
                crop: cropNames.join(", ")
            });
            const prompt = `${promptTemplate}
            IMPORTANT: Provide reasoning in ${region.primaryLanguage}.
            Return JSON only: {"vitality": string, "growth_stage": string, "confidence": number (0.0-1.0), "signals": string[]}`;

            const raw = await directGroqFetch(prompt, JSON.stringify(context));
            const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());

            return {
                modelId: 'botanist',
                confidence: parsed.confidence || 0.5,
                diagnosis: `${parsed.growth_stage} - ${parsed.vitality}`,
                signals: parsed.signals || []
            };
        } catch (err) {
            console.error("[EnsembleRouter] Botanist expert failed:", err);
            return { modelId: 'botanist', confidence: 0, diagnosis: "Error", signals: [] };
        }
    }

    private async queryGeologist(feat: any): Promise<ExpertOpinion> {
        try {
            // 🌎 Step 1: Real Geospatial Lookup (Supabase GeoCache)
            const gps = feat.gps || { lat: 14.6819, lng: 77.8963 }; // Narpala default
            const supabase = getSupabaseServerAdmin();
            
            const { data, error } = await supabase.rpc('find_nearby_cache', {
                p_lat: gps.lat,
                p_lng: gps.lng,
                radius_km: 5.0,
                p_crop_name: null
            });

            if (!error && data && data.length > 0 && data[0].soil_type) {
                return {
                    modelId: 'geologist',
                    confidence: 0.95,
                    diagnosis: data[0].soil_type,
                    signals: ['GeoCache Verified Hit']
                };
            }

            // 🌎 Step 2: Groq Llama-3.3 Fallback for Soil Reasoning
            const groqPrompt = `GPS: lat ${gps.lat}, lng ${gps.lng} (Andhra Pradesh, India). ` +
                `Based on this location, identify the likely soil type and moisture retention levels. 
                Return JSON only: {"soil_type": string, "confidence": number (0-1), "signals": string[]}`;

            const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: MODEL_CONFIG.GROQ_LLAMA,
                    messages: [{ role: 'user', content: groqPrompt }],
                    max_tokens: 200,
                    temperature: 0.1
                })
            });

            const groqData = await response.json();
            const parsed = JSON.parse(groqData.choices[0].message.content.replace(/```json|```/g, '').trim());

            return {
                modelId: 'geologist',
                confidence: parsed.confidence || 0.5,
                diagnosis: parsed.soil_type || "Unknown",
                signals: parsed.signals || []
            };
        } catch (err) {
            console.error("[EnsembleRouter] Geologist expert failed:", err);
            return { modelId: 'geologist', confidence: 0.3, diagnosis: "Red Soil - Dry (fallback)", signals: [] };
        }
    }
}

export const sovereignRouter = new SovereignEnsembleRouter();
