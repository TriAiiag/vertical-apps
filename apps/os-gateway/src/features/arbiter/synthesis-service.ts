import { evaluateTrust } from '@/features/trust/trust-evaluator';
import { directAnthropicFetch } from '@/lib/ai/ai-clients';
import { ARBITER_SYSTEM_PROMPT } from '@/lib/ai/arbiter-prompt';
import { ARBITER_MODEL, ARBITER_PROMPT_VERSION } from '@/lib/config/arbiter-config';

export class SynthesisService {
    /**
     * Synthesizes a final decision using the Mixture-of-Experts (MoE) outputs.
     */
    static async synthesizeDecision(
        vision: any,
        environment: any,
        biocontrol: any,
        conflict: any,
        farmer_profile: any,
        ruleEngineResult: any,
        whisper_note?: string
    ): Promise<{ decision: any, safetyOverride: boolean }> {
        
        const userMessage = JSON.stringify({
            VISION_OUTPUT: vision,
            ENVIRONMENT: environment,
            BIOCONTROL: biocontrol,
            CONFLICT: conflict,
            FARMER: farmer_profile,
            APPROVED_INTERVENTIONS: ruleEngineResult.approved_interventions,
            RULE_ENGINE_REASONING: ruleEngineResult.reasoning,
            WHISPER_NOTE: whisper_note || null
        }, null, 2);

        const rawResponse = await directAnthropicFetch(ARBITER_SYSTEM_PROMPT, userMessage, ARBITER_MODEL, 0.2, 2500);
        const arbiterDecision = JSON.parse(rawResponse.replace(/```json|```/g, '').trim());

        let safetyOverride = false;
        if (arbiterDecision.intervention?.formulation_ref) {
            const approvedRefs = ruleEngineResult.approved_interventions.map((i: any) => i.formulation_ref?.toLowerCase());
            const chosen = arbiterDecision.intervention.formulation_ref.toLowerCase();
            
            // Safety Check: Ensure the LLM didn't invent a remedy not approved by the rule engine
            if (!approvedRefs.some((r: string) => r?.includes(chosen) || chosen.includes(r ?? ''))) {
                arbiterDecision.intervention = null;
                arbiterDecision.status = 'ESCALATE_TO_AGRONOMIST';
                safetyOverride = true;
            }
        }

        return { decision: arbiterDecision, safetyOverride };
    }

    /**
     * Wraps a raw decision with trust evaluation metadata.
     */
    static applyTrustEnvelope(
        response: any,
        commercePreFlightOk: boolean,
        evidenceCount: number,
        decisionId?: string,
        fraudDetails?: string | null,
        isGpsVerified: boolean = true,
        isLiveCapture: boolean = true
    ) {
        const confidence = response.confidence || 0;
        const affectedArea = response.affected_area_pct || 0;

        const trust_envelope = evaluateTrust({
            confidence,
            affectedArea,
            isGpsVerified,
            isLiveCapture,
            idempotencyState: 'new',
            evidenceFreshness: 'fresh',
            verificationSource: 'arbiter',
            isOnboardingComplete: commercePreFlightOk
        });

        const legacy_trust = {
            model_used: ARBITER_MODEL,
            prompt_version: ARBITER_PROMPT_VERSION,
            evidence_count: evidenceCount,
            human_review_required: response.human_review_required || (confidence < 75) || !isGpsVerified || !!fraudDetails,
            safe_for_listing: trust_envelope.safe_for_listing,
            market_grade: trust_envelope.market_grade,
            fraud_details: fraudDetails,
            is_gps_verified: isGpsVerified,
            is_live_capture: isLiveCapture,
            farmer_friendly_rejection: trust_envelope.farmer_friendly_rejection,
            recovery_steps: !trust_envelope.safe_for_listing && confidence < 80 
                ? "Ensure you are in a well-lit area, hold the camera steady, and focus directly on the leaf symptoms."
                : !trust_envelope.safe_for_listing && affectedArea >= 20
                    ? "Apply the suggested remedies and re-scan in 48 hours to verify improvement."
                    : null
        };

        return { 
            ...response, 
            ...legacy_trust, 
            trust_envelope, 
            id: decisionId 
        };
    }
}
