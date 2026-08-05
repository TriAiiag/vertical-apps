import { VisionExpertOutput, EarthEngineContext, PredictiveRiskAlert } from "./conflict-types";
import { BiocontrolContext } from "./geospatial-cache";
import { ARBITER_THRESHOLDS } from '@/lib/config/arbiter-thresholds';

export function scoreVisionVsEnvironment(
    vision: VisionExpertOutput,
    env:    EarthEngineContext,
    log:    string[]
): number {
    let s = 0;
    if (vision.pattern_type === 'fungal' && vision.confidence > 0.7) {
        if (env.temp_celsius > 40 && env.humidity_pct < 20) {
            s += 0.85;
            log.push(`Fungal diagnosis (${(vision.confidence * 100).toFixed(0)}%) conflicts with extreme heat/drought (${env.temp_celsius}°C, ${env.humidity_pct}% humidity).`);
        } else if (env.temp_celsius > 38 && env.humidity_pct < 30) {
            s += 0.60;
            log.push(`Fungal diagnosis conflicts with high heat and low humidity (${env.temp_celsius}°C, ${env.humidity_pct}%).`);
        }
    }
    if (env.arbiter_flag === 'ABIOTIC_STRESS_LIKELY' && vision.pattern_type !== 'abiotic') {
        s += 0.45;
        log.push(`Earth Engine flagged ABIOTIC_STRESS_LIKELY but vision detected ${vision.pattern_type}.`);
    }
    if (env.drought_stress_idx > 0.75 && vision.pattern_type === 'pest' && vision.confidence < 0.80) {
        s += 0.30;
        log.push(`Severe drought stress with uncertain pest diagnosis.`);
    }
    if (env.ndvi_trend === 'DECLINING_RAPID' && vision.confidence < 0.70) {
        s += 0.25;
        log.push(`Rapid NDVI decline but low vision confidence.`);
    }
    if (vision.pattern_type === 'fungal' && env.humidity_pct > 75 && env.temp_celsius < 32) {
        s -= 0.15;
        log.push(`Fungal diagnosis consistent with favorable conditions.`);
    }
    return Math.max(0, Math.min(s, 1));
}

export function scoreBiocontrol(
    bio:       BiocontrolContext,
    vision:    VisionExpertOutput,
    threshold: number,
    log:       string[]
): number {
    if (!bio.beneficials_detected) return 0;
    const familyScore = Math.min(bio.families_present.length / 3, 1.0);
    if (bio.override_signal) {
        log.push(`Biocontrol override active: ${bio.families_present.join(', ')} detected.`);
        if (vision.pattern_type === 'pest') return 0.85;
        return 0.60;
    }
    return familyScore * 0.25;
}

export function scoreConfidenceUncertainty(
    vision: VisionExpertOutput,
    log:    string[]
): number {
    if (vision.confidence >= ARBITER_THRESHOLDS.DISEASE_CONFIDENCE_GATE) return 0;
    if (vision.confidence < 0.50) {
        log.push(`Vision confidence critically low (${(vision.confidence * 100).toFixed(0)}%).`);
        return 0.90;
    }
    if (vision.confidence < 0.70) {
        log.push(`Vision confidence below threshold (${(vision.confidence * 100).toFixed(0)}%).`);
        return 0.65;
    }
    return 0.35;
}

export function checkPredictiveRisk(
    vision: VisionExpertOutput,
    env:    EarthEngineContext,
    log:    string[]
): PredictiveRiskAlert | null {
    if (vision.confidence > 0.5) return null;
    if (!env.historical_outbreak) return null;
    let matchScore = 0;
    if (env.humidity_pct > 70) matchScore += 0.35;
    if (env.ndvi_trend === 'DECLINING_SLOW' || env.ndvi_trend === 'DECLINING_RAPID') matchScore += 0.25;
    if (env.regional_disease_pressure === 'HIGH') matchScore += 0.25;
    if (env.rainfall_mm_14d > 20) matchScore += 0.15;

    if (matchScore >= 0.70) {
        log.push(`Predictive risk: conditions match ${env.historical_outbreak} at ${Math.round(matchScore * 100)}% similarity.`);
        return {
            type: 'PROACTIVE_SCOUTING',
            confidence: matchScore >= 0.85 ? 'HIGH' : 'MEDIUM',
            historical_event: env.historical_outbreak,
            conditions_match_pct: Math.round(matchScore * 100),
            message: `Conditions match last year's ${env.historical_outbreak}. Scout now.`
        };
    }
    return null;
}
