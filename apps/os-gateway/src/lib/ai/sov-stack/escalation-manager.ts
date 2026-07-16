import { hardwareRelay } from '../../hardware/haptic-voice-relay';

/**
 * ESCALATION MANAGER — v2
 *
 * FIX: Removed hardcoded GPS coordinates (Narpala, AP).
 *      lat/lng now come from the EscalationRequest — passed dynamically
 *      from wherever identifyDisease() was called.
 *
 * The Inference Ladder: Edge (Tier 1) → Cloud Lite → Specialist → Oracle → Founder
 */

export interface EscalationRequest {
    edgeState: {
        diseaseFeatures: string[];
        soilFeatures:    string[];
        confidence:      number;
    };
    rawImageCacheKey?: string;
    timestamp:         number;
    // FIX: lat/lng now required — no more hardcoded village coordinates
    gps: {
        lat: number;
        lng: number;
    };
    farmerId?:  string;
    cropName?:  string;
    language?:  string;
}

export interface EscalationResult {
    tierReachingConsensus:
        | 'TIER_1_EDGE'
        | 'TIER_2_CLOUD_LITE'
        | 'TIER_3_SPECIALIST'
        | 'TIER_4_ORACLE'
        | 'TIER_5_FOUNDER';
    diagnosis:            string;
    confidence:           number;
    isOfflineQueued?:     boolean;
    federatedGroupCount?: number;
}

export class EscalationManager {
    private offlineQueue: EscalationRequest[] = [];

    public async escalate(request: EscalationRequest): Promise<EscalationResult> {
        const { gps, edgeState } = request;

        console.warn(
            `[Escalation] Tier 1 edge failed (conf: ${edgeState.confidence.toFixed(2)}) ` +
            `at ${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}`
        );

        // Gate: no plant detected — abort early, save battery/quota
        if (edgeState.soilFeatures.includes("No Plant Detected")) {
            return {
                tierReachingConsensus: 'TIER_1_EDGE',
                diagnosis:  "No plant visible",
                confidence: 1.0
            };
        }

        // Offline: queue for later sync
        if (typeof window !== 'undefined' && !navigator.onLine) {
            console.warn('[Escalation] Offline — queuing for sync.');
            this.offlineQueue.push(request);
            hardwareRelay.vibrate([100, 50, 100, 50, 100]);
            hardwareRelay.speak("Saved to outbox. Will analyse when connected.");
            return {
                tierReachingConsensus: 'TIER_1_EDGE',
                diagnosis:        "Queued for offline sync",
                confidence:       0,
                isOfflineQueued:  true
            };
        }

        // Tier 2: Cloud lite — lightweight API call with text features only
        try {
            const tier2Result = await this.callTier2(request);
            if (tier2Result.confidence >= 0.75) {
                console.warn(`[Escalation] Tier 2 consensus at ${(tier2Result.confidence * 100).toFixed(0)}%`);
                return { ...tier2Result, tierReachingConsensus: 'TIER_2_CLOUD_LITE' };
            }

            // Tier 3: Full image specialist
            const tier3Result = await this.callTier3(request);
            if (tier3Result.confidence >= 0.70) {
                console.warn(`[Escalation] Tier 3 consensus at ${(tier3Result.confidence * 100).toFixed(0)}%`);
                return { ...tier3Result, tierReachingConsensus: 'TIER_3_SPECIALIST' };
            }

            // Tier 4: Oracle (strongest available model)
            const tier4Result = await this.callTier4(request);
            if (tier4Result.confidence >= 0.65) {
                return { ...tier4Result, tierReachingConsensus: 'TIER_4_ORACLE' };
            }

            // Tier 5: Human agronomist escalation
            console.warn('[Escalation] All tiers inconclusive — escalating to human agronomist.');
            return {
                tierReachingConsensus: 'TIER_5_FOUNDER',
                diagnosis:  "Requires human agronomist review",
                confidence: 0
            };

        } catch (err) {
            console.error('[Escalation] Cascade failed:', err);
            this.offlineQueue.push(request);
            return {
                tierReachingConsensus: 'TIER_1_EDGE',
                diagnosis:       "Analysis failed — queued for retry",
                confidence:      0,
                isOfflineQueued: true
            };
        }
    }

    // ── Tier implementations (replace with real calls) ────────────────────────

    private async callTier2(request: EscalationRequest): Promise<Omit<EscalationResult, 'tierReachingConsensus'>> {
        // Text-only: sends feature strings, not images (bandwidth efficient)
        const base = process.env.GATEWAY_BASE_URL || '';
        const res = await fetch(`${base}/api/intelligence/validate`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({
                features:   request.edgeState.diseaseFeatures,
                soil:       request.edgeState.soilFeatures,
                gps:        request.gps,                    // dynamic GPS
                crop:       request.cropName,
                language:   request.language
            })
        });
        const data = await res.json();
        return { diagnosis: data.diagnosis, confidence: data.confidence };
    }

    private async callTier3(request: EscalationRequest): Promise<Omit<EscalationResult, 'tierReachingConsensus'>> {
        const base = process.env.GATEWAY_BASE_URL || '';
        const res = await fetch(`${base}/api/arbiter`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({
                lat: request.gps.lat,
                lng: request.gps.lng,
                crop_name: request.cropName,
                farmer_profile: {
                    farmer_id: request.farmerId,
                    language: request.language
                }
            })
        });
        const data = await res.json();
        return { 
            diagnosis: data.final_diagnosis || "Escalated for safety", 
            confidence: data.confidence || 0 
        };
    }

    private async callTier4(request: EscalationRequest): Promise<Omit<EscalationResult, 'tierReachingConsensus'>> {
        const base = process.env.GATEWAY_BASE_URL || '';
        const res = await fetch(`${base}/api/intelligence/shield`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({
                features:    request.edgeState.diseaseFeatures,
                soil:        request.edgeState.soilFeatures,
                gps:         request.gps,              // dynamic GPS
                crop:        request.cropName,
                tier:        4,
                use_oracle:  true
            })
        });
        const data = await res.json();
        return { diagnosis: data.diagnosis, confidence: data.confidence };
    }

    // ── Offline queue sync ────────────────────────────────────────────────────
    public async flushOfflineQueue(): Promise<void> {
        if (this.offlineQueue.length === 0) return;

        console.warn(`[Escalation] Flushing ${this.offlineQueue.length} queued requests...`);

        const queue = [...this.offlineQueue];
        this.offlineQueue = [];

        for (const request of queue) {
            try {
                await this.escalate(request);
            } catch (err) {
                console.error('[Escalation] Flush failed for request:', err);
                this.offlineQueue.push(request); // re-queue on failure
            }
        }
    }

    public getQueueLength(): number {
        return this.offlineQueue.length;
    }
}

export const escalationManager = new EscalationManager();
