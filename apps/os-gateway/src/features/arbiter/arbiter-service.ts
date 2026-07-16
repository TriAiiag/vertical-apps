import { NextRequest, NextResponse } from 'next/server';
import { ArbiterRequest, ArbiterResponse, ArbiterTextRequest, ArbiterSecondaryRequest } from '@jayeone/shared-logic';
import { isFeatureEnabled, captureAIEvent } from '@/lib/posthog-node';
import { logAuditEvent } from '@/features/audit/audit-logger';
import { AuditService } from '@/lib/services/audit-service';
import { VerificationService } from './verification-service';
import { InferenceService } from './inference-service';
import { ImageService } from '@/lib/services/image-service';
import { SynthesisService } from './synthesis-service';
import { DecisionService } from './decision-service';
import { IdempotencyService } from './idempotency-service';
import { ModelRegistry } from '@/lib/ai/model-registry';
import '@/lib/ai/model-instances'; // Side-effect: register models
import { SecurityService } from '@/lib/services/security-service';
import { OverrideAuditService } from '@/lib/services/override-audit-service';
import { ARBITER_PROMPT_VERSION } from '@/lib/config/arbiter-config';
import { FarmContext } from '@/lib/types/farm';

export class ArbiterService {
    /**
     * Orchestrates the entire Arbiter decision flow.
     */
    static async processRequest(req: NextRequest, body: any, ip: string): Promise<NextResponse> {
        const startTime = Date.now();
        const farmerId = body.farmer_profile?.farmer_id;
        const { sync_id } = body;

        // 🛡️ Guard: Mandatory Farmer Identity (Issue #3)
        if (!farmerId) {
            return NextResponse.json({ error: "Missing farmer_profile.farmer_id" }, { status: 400 });
        }

        try {
            // 🛡️ Backward Compatibility: Upsert flow_type if missing
            if (!body.flow_type) {
                if (body.secondary_answers) body.flow_type = 'SECONDARY';
                else if (body.whisper_note && !body.images) body.flow_type = 'TEXT';
                else body.flow_type = 'VISION';
            }

            const request = body as ArbiterRequest;

            // 🛡️ Defense-in-depth Size Guard (Ensures unit tests pass without middleware)
            const bodyString = JSON.stringify(body);
            if (bodyString.length > 8 * 1024 * 1024) {
                return NextResponse.json({ error: "Payload too large. Max 8MB." }, { status: 413 });
            }

            // 🛡️ PERSISTENT RATE LIMITING
            const limitError = await SecurityService.checkArbiterRateLimits(ip, farmerId);
            if (limitError) {
                return NextResponse.json({ error: limitError }, { status: 429 });
            }

            let vision: any = null;
            let environment: any = null;
            let biocontrol: any = null;
            let conflict: any = null;
            let secondary_answers = (request.flow_type === 'SECONDARY') ? request.secondary_answers : null;
            let crop_name = request.crop_name;
            let farmer_profile = request.farmer_profile;
            let crop_loss_risk_pct = 0;
            let whisper_note = (request.flow_type === 'TEXT' || request.flow_type === 'VISION') ? request.whisper_note : null;
            let images = (request.flow_type === 'VISION') ? request.images : null;
            let lat = (request.flow_type === 'VISION') ? request.lat : 0;
            let lng = (request.flow_type === 'VISION') ? request.lng : 0;
            let session_token = (request.flow_type === 'VISION') ? request.session_token : null;
            let crops = (request.flow_type === 'VISION') ? request.crops || [] : [];

            // 🛡️ Phase 6: Idempotency Logic
            if (sync_id) {
                const cached = await IdempotencyService.getCachedDecision(sync_id, true);
                if (cached) return NextResponse.json(cached);
            }

            // 🛡️ Phase 5: Verification Integrity
            const isLiveCapture = (request.flow_type === 'VISION') ? request.is_live_capture : false;
            const verification = await VerificationService.verifyScanIntegrity(
                farmerId,
                lat,
                lng,
                session_token || undefined,
                isLiveCapture
            );

            let { commercePreFlightOk, isGpsVerified, sessionTokenValid, fraudWarning } = verification;
            
            const decisionId = sync_id || crypto.randomUUID();
            const stagedImagePaths: string[] = [];
            let visionModelUsed = 'unknown';
            let rawVisionOutput = null;
            let safetyOverrideFired = false;

            // 🛰️ Sovereign MoE Dispatch (VISION FLOW)
            if (request.flow_type === 'VISION') {
                console.warn(`[ArbiterService][${decisionId}] Processing VISION request for: ${crop_name || 'Unknown'}`);
                
                const stagingPromise = ImageService.stageScoutingImages(decisionId, request.images);
                
                const inference = await InferenceService.runEnsembleInference(
                    request.images,
                    request.lat,
                    request.lng,
                    request.crop_name,
                    request.crops || [],
                    request.farmer_profile,
                    request.notes || request.whisper_note
                );

                vision = inference.vision;
                environment = inference.environment;
                biocontrol = inference.biocontrol;
                conflict = inference.conflict;
                visionModelUsed = inference.visionModelUsed;
                rawVisionOutput = inference.rawVisionOutput;
                crop_loss_risk_pct = inference.crop_loss_risk_pct;
                
                const stagedPaths = await stagingPromise;
                stagedImagePaths.push(...stagedPaths);
            } else if (request.flow_type === 'TEXT') {
                const textReq = request as ArbiterTextRequest;
                if (!textReq.whisper_note) {
                    return NextResponse.json({ error: "Missing whisper_note for TEXT flow" }, { status: 400 });
                }

                const aiResponse = await ModelRegistry.callByTier(0, { 
                    prompt: textReq.whisper_note,
                    systemPrompt: "You are the Jayeone OS Arbiter. Answer the farmer's question about their crop clearly and professionally. If they describe a problem, suggest they take a photo-scan for full verification."
                });

                const response = SynthesisService.applyTrustEnvelope({
                    status: 'MONITOR',
                    final_diagnosis: "Voice/Text Query",
                    farmer_message: aiResponse,
                    confidence: 100,
                    latency_ms: Date.now() - startTime
                }, true, 0, decisionId, null, false, false);

                await AuditService.logArbiterDecision({
                    id: decisionId,
                    farmer_id: farmerId,
                    crop_name: textReq.crop_name,
                    vision: { disease: "Voice/Text Query", confidence: 100 },
                    rule_status: 'SAFE',
                    final_status: 'MONITOR',
                    conflict_score: 0,
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms: Date.now() - startTime,
                    scouting_images: [],
                    request_ip: ip,
                    full_response: response,
                    whisper_note: textReq.whisper_note
                });
                return NextResponse.json(response);

            } else if (request.flow_type === 'SECONDARY') {
                const secReq = request as ArbiterSecondaryRequest;
                if (!sync_id) {
                    return NextResponse.json({ error: "Missing sync_id for SECONDARY flow" }, { status: 400 });
                }

                const previousScan = await IdempotencyService.getCachedDecision(sync_id, true);
                if (!previousScan) {
                    return NextResponse.json({ error: "Original scan not found for follow-up" }, { status: 404 });
                }

                // Refine the previous vision based on new answers
                const refinedVision = DecisionService.resolveVisionFromAnswers(previousScan, secReq.secondary_answers);
                
                // Re-evaluate triage with refined vision
                const triage = DecisionService.evaluateTriage(
                    refinedVision,
                    previousScan.environment || {}, 
                    previousScan.biocontrol || {},
                    previousScan.conflict || { conflict_level: 'NONE' },
                    { 
                        farmer_id: farmerId, 
                        market: secReq.farmer_profile.market, 
                        crop_name: secReq.crop_name 
                    } as any,
                    previousScan.crop_loss_risk_pct || 0,
                    startTime
                );

                if (triage.status !== 'RECOMMEND') {
                    await AuditService.logArbiterDecision({
                        id: decisionId,
                        farmer_id: farmerId,
                        crop_name: secReq.crop_name,
                        vision: refinedVision,
                        rule_status: triage.status,
                        final_status: triage.response.status,
                        conflict_score: previousScan.conflict?.conflict_score || 0,
                        prompt_version: ARBITER_PROMPT_VERSION,
                        latency_ms: Date.now() - startTime,
                        scouting_images: previousScan.scouting_images || [],
                        request_ip: ip,
                        full_response: triage.response
                    });
                    return NextResponse.json(triage.response);
                }

                const synthesis = await SynthesisService.synthesizeDecision(
                    refinedVision,
                    previousScan.environment || {},
                    previousScan.biocontrol || {},
                    previousScan.conflict || { conflict_level: 'NONE' },
                    secReq.farmer_profile,
                    triage.ruleEngineResult,
                    undefined
                );

                const finalResponse = SynthesisService.applyTrustEnvelope(
                    synthesis.decision,
                    true,
                    1,
                    decisionId,
                    null,
                    previousScan.is_gps_verified,
                    previousScan.is_live_capture
                );

                await AuditService.logArbiterDecision({
                    id: decisionId,
                    farmer_id: farmerId,
                    crop_name: secReq.crop_name,
                    vision: refinedVision,
                    rule_status: triage.status,
                    final_status: finalResponse.status,
                    conflict_score: previousScan.conflict?.conflict_score || 0,
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms: Date.now() - startTime,
                    scouting_images: previousScan.scouting_images || [],
                    request_ip: ip,
                    full_response: finalResponse,
                    whisper_note: undefined
                });
                return NextResponse.json(finalResponse);
            }

            if (!vision || !environment || !biocontrol || !conflict) {
                return NextResponse.json(
                    { error: `Missing required expert inputs for ${request.flow_type} flow.` },
                    { status: 400 }
                );
            }

            // ── Gate: CRITICAL conflicts ──────────────────────────────────────────
            const criticalResult = DecisionService.checkCriticalConflict(conflict, vision, startTime);
            if (criticalResult) {
                await AuditService.logArbiterDecision({
                    id:             decisionId,
                    farmer_id:      farmer_profile.farmer_id,
                    crop_name,
                    vision,
                    rule_status:    'BYPASSED_CRITICAL_CONFLICT',
                    final_status:   'ESCALATE_TO_AGRONOMIST',
                    conflict_score: conflict.conflict_score,
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms:     Date.now() - startTime,
                    confidence:     0,
                    affected_area:  vision.affected_area_pct,
                    scouting_images: stagedImagePaths,
                    vision_model_used: visionModelUsed,
                    raw_vision_output: rawVisionOutput,
                    safety_override_fired: safetyOverrideFired,
                    request_ip:     ip,
                    lat,
                    lng,
                    is_gps_verified: isGpsVerified,
                    is_live_capture: isLiveCapture,
                    session_token_valid: sessionTokenValid
                });
                return NextResponse.json(criticalResult.response);
            }

            // ── Gate: HARD conflict ───────────────────────────────────────────────
            const hardResult = DecisionService.checkHardConflictGate(conflict, secondary_answers, startTime);
            if (hardResult) return NextResponse.json(hardResult.response, { status: 202 });

            // ── Step 1: Bayer Rule Engine ─────────────────────────────────────────
            const resolvedVision = DecisionService.resolveVisionFromAnswers(vision, secondary_answers);

            const overrideStatus = await SecurityService.verifyEmergencyOverride(req, body, ip);
            if (overrideStatus.error) {
                return NextResponse.json({ success: false, error: overrideStatus.error }, { status: 403 });
            }
            const emergency_override = overrideStatus.isAllowed;

            if (emergency_override) {
                await OverrideAuditService.logOverride({
                    admin_ip: ip,
                    farmer_id: farmer_profile.farmer_id || null,
                    original_advice: 'BLOCKED_BY_BAYER_SAFETY',
                    overridden_to: 'MANUAL_OVERRIDE_ACTIVE',
                    reason: request.override_reason || 'No reason provided'
                });
            }

            const farmContext: FarmContext = {
                lat:        lat || 0,
                lng:        lng || 0,
                crop_name:  crop_name || 'Unknown',
                farmer_id:  farmer_profile.farmer_id,
                market:     farmer_profile.market,
                language:   farmer_profile.language,
                ppe_availability: (farmer_profile.ppe_availability as any) || 'none',
                heat_stress_index: (environment?.temp_celsius || 0) > 35 ? 0.9 : 0.2,
                is_biocontrol_active: biocontrol?.override_signal || false,
                emergency_override: emergency_override
            };

            const triage = DecisionService.evaluateTriage(
                resolvedVision,
                environment,
                biocontrol,
                conflict,
                farmContext,
                crop_loss_risk_pct ?? 0,
                startTime
            );

            const { ruleEngineResult } = triage;

            if (triage.status === 'ESCALATE_TO_AGRONOMIST' || triage.status === 'MONITOR' || triage.status === 'TRIAGE_ESCALATION') {
                const finalResponse = (triage.status === 'MONITOR') 
                    ? SynthesisService.applyTrustEnvelope(triage.response, commercePreFlightOk, images?.length || 0, decisionId)
                    : (triage.status === 'TRIAGE_ESCALATION')
                        ? SynthesisService.applyTrustEnvelope(triage.response, commercePreFlightOk, images?.length || 0, decisionId, fraudWarning, isGpsVerified, isLiveCapture)
                        : SynthesisService.applyTrustEnvelope(triage.response, commercePreFlightOk, images?.length || 0, decisionId);

                await AuditService.logArbiterDecision({
                    id:             decisionId,
                    farmer_id:      farmer_profile.farmer_id,
                    crop_name:      crop_name || 'Unknown',
                    vision:         resolvedVision,
                    rule_status:    triage.response.rule_engine_status,
                    final_status:   triage.response.status,
                    conflict_score: conflict.conflict_score,
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms:     Date.now() - startTime,
                    confidence:     triage.response.confidence,
                    affected_area:  vision.affected_area_pct,
                    scouting_images: stagedImagePaths,
                    vision_model_used: visionModelUsed,
                    raw_vision_output: rawVisionOutput,
                    safety_override_fired: safetyOverrideFired,
                    request_ip:     ip,
                    lat,
                    lng,
                    fraud_details:  fraudWarning,
                    is_live_capture: isLiveCapture,
                    is_gps_verified: isGpsVerified,
                    session_token_valid: sessionTokenValid,
                    full_response:  finalResponse,
                    whisper_note:   whisper_note || undefined
                });

                return NextResponse.json(finalResponse);
            }

            // ── Step 3: LLM Synthesis ─────────────────────────────────────────────
            const isSynthesisEnabled = await isFeatureEnabled('arbiter-synthesis-v2', farmerId);

            if (!isSynthesisEnabled) {
                const standardResponse = {
                    status:            ruleEngineResult.approved_interventions.length > 0 ? 'RECOMMEND' : 'MONITOR',
                    confidence:        resolvedVision.confidence,
                    final_diagnosis:   resolvedVision.disease,
                    diagnosis_basis:   'Standard Rule Engine Advice (AI Synthesis Disabled)',
                    intervention:      ruleEngineResult.approved_interventions[0] || null,
                    recheck_schedule:  { hours: 48, trigger: 'Check crop health' },
                    farmer_message:    'Follow the standard organic protocol below.',
                    arbiter_reasoning: ruleEngineResult.reasoning,
                    escalation_flag:   false,
                    human_review_required: false,
                    rule_engine_status: ruleEngineResult.status,
                    prompt_version:    'v_standard_no_llm',
                    latency_ms:        Date.now() - startTime
                };

                const finalStandardResponse = SynthesisService.applyTrustEnvelope(standardResponse, commercePreFlightOk, images?.length || 0, decisionId, fraudWarning, isGpsVerified, isLiveCapture);

                await AuditService.logArbiterDecision({
                    id:             decisionId,
                    farmer_id:      farmer_profile.farmer_id,
                    crop_name:      crop_name || 'Unknown',
                    vision:         resolvedVision,
                    rule_status:    ruleEngineResult.status,
                    final_status:   standardResponse.status as any,
                    confidence:     resolvedVision.confidence,
                    affected_area:  resolvedVision.affected_area_pct,
                    intervention:   standardResponse.intervention?.advice,
                    conflict_score: conflict.conflict_score,
                    prompt_version: 'v_standard_no_llm',
                    latency_ms:     Date.now() - startTime,
                    scouting_images: stagedImagePaths,
                    vision_model_used: visionModelUsed,
                    raw_vision_output: rawVisionOutput,
                    safety_override_fired: false,
                    request_ip:     ip,
                    lat,
                    lng,
                    fraud_details:  fraudWarning,
                    is_live_capture: isLiveCapture,
                    is_gps_verified: isGpsVerified,
                    session_token_valid: sessionTokenValid,
                    full_response:  finalStandardResponse,
                    whisper_note:   whisper_note || undefined
                });
                
                await logAuditEvent(farmer_profile.farmer_id, 'trust_assigned', {
                    decision_id: decisionId,
                    safe_for_listing: finalStandardResponse.trust_envelope.safe_for_listing,
                    market_grade: finalStandardResponse.trust_envelope.market_grade
                });

                return NextResponse.json(finalStandardResponse);
            }

            const { decision: arbiterDecision, safetyOverride } = await SynthesisService.synthesizeDecision(
                resolvedVision,
                environment,
                biocontrol,
                conflict,
                farmer_profile,
                ruleEngineResult,
                whisper_note || undefined
            );
            safetyOverrideFired = safetyOverride;

            const finalArbiterResponse = SynthesisService.applyTrustEnvelope({
                ...arbiterDecision,
                rule_engine_status: ruleEngineResult.status,
                latency_ms: Date.now() - startTime
            }, commercePreFlightOk, images?.length || 0, decisionId, fraudWarning, isGpsVerified, isLiveCapture);

            await AuditService.logArbiterDecision({
                id:             decisionId,
                farmer_id:      farmer_profile.farmer_id,
                crop_name:      crop_name || 'Unknown',
                vision:         resolvedVision,
                rule_status:    ruleEngineResult.status,
                final_status:   arbiterDecision.status,
                conflict_score: conflict.conflict_score,
                prompt_version: ARBITER_PROMPT_VERSION,
                latency_ms:     Date.now() - startTime,
                intervention:   arbiterDecision.intervention?.formulation_ref,
                confidence:     arbiterDecision.confidence,
                affected_area:  vision.affected_area_pct,
                scouting_images: stagedImagePaths,
                vision_model_used: visionModelUsed,
                raw_vision_output: rawVisionOutput,
                safety_override_fired: safetyOverrideFired,
                request_ip:     ip,
                lat:            lat,
                lng:            lng,
                fraud_details:  fraudWarning,
                is_live_capture: isLiveCapture,
                is_gps_verified: isGpsVerified,
                session_token_valid: sessionTokenValid,
                spectral_match_score: arbiterDecision.trust_envelope?.spectral_match_score || 1.0,
                full_response:  finalArbiterResponse,
                whisper_note:   whisper_note || undefined
            });

            await logAuditEvent(farmer_profile.farmer_id, 'trust_assigned', {
                decision_id: decisionId,
                safe_for_listing: finalArbiterResponse.trust_envelope.safe_for_listing,
                market_grade: finalArbiterResponse.trust_envelope.market_grade,
                path: 'llm_synthesis'
            });

            return NextResponse.json(finalArbiterResponse);

        } catch (err: any) {
            console.error('[ArbiterService] Unhandled error:', err);
            await SecurityService.refundArbiterRateLimits(ip, farmerId);
            return NextResponse.json({ status: 'ESCALATE_TO_AGRONOMIST', error: "Internal Error" }, { status: 500 });
        }
    }
}
