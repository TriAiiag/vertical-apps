/**
 * CONFLICT DETECTOR (Cleaned)
 */

import { BiocontrolContext } from './geospatial-cache';
import { ARBITER_THRESHOLDS } from '@/lib/config/arbiter-thresholds';
import {
    VisionExpertOutput,
    EarthEngineContext,
    ConflictDetectorInput,
    ConflictLevel,
    ConflictType,
    ConflictDetectorOutput
} from './conflict-types';
import {
    scoreVisionVsEnvironment,
    scoreBiocontrol,
    scoreConfidenceUncertainty,
    checkPredictiveRisk
} from './conflict-scoring';
import { buildSecondaryQuestions } from './secondary-inspection';

export * from './conflict-types';

const BIOCONTROL_OVERRIDE_THRESHOLDS: Record<string, number> = {
    IN_smallholder: 6,
    DE_organic:     5,
    BR_commercial:  8,
    default:        6
};

export function runConflictDetector(input: ConflictDetectorInput): ConflictDetectorOutput {
    const { vision, environment, biocontrol, farmer_market } = input;
    const reasoning: string[] = [];
    let score = 0;
    let primaryConflictType: ConflictType = 'NONE';

    const visionEnvScore = scoreVisionVsEnvironment(vision, environment, reasoning);
    score += visionEnvScore * 0.40;
    if (visionEnvScore > 0.5) primaryConflictType = 'VISION_VS_ENVIRONMENT';

    const bioThreshold = BIOCONTROL_OVERRIDE_THRESHOLDS[farmer_market ?? 'default'] ?? BIOCONTROL_OVERRIDE_THRESHOLDS.default;
    const bioScore = scoreBiocontrol(biocontrol, vision, bioThreshold, reasoning);
    score += bioScore * 0.35;
    if (bioScore > 0.7 && primaryConflictType === 'NONE') primaryConflictType = 'BIOCONTROL_OVERRIDE';

    const confScore = scoreConfidenceUncertainty(vision, reasoning);
    score += confScore * 0.25;
    if (confScore > 0.8 && primaryConflictType === 'NONE') primaryConflictType = 'LOW_CONFIDENCE_VISION';

    score = Math.min(score, 1.0);

    const predictiveAlert = checkPredictiveRisk(vision, environment, reasoning);
    if (predictiveAlert && primaryConflictType === 'NONE') primaryConflictType = 'PREDICTIVE_RISK';

    const level = getConflictLevel(score);
    const routing = getRouting(level);

    const output: ConflictDetectorOutput = {
        conflict_score: Math.round(score * 100) / 100,
        conflict_level: level,
        conflict_type:  primaryConflictType,
        routing,
        reasoning
    };

    if (level === 'SOFT') {
        output.caution_note = buildCautionNote(primaryConflictType, vision, environment, biocontrol);
    }

    if (level === 'HARD') {
        output.secondary_questions = buildSecondaryQuestions(primaryConflictType, vision, environment);
    }

    if (predictiveAlert) {
        output.predictive_alert = predictiveAlert;
    }

    return output;
}

function getConflictLevel(score: number): ConflictLevel {
    if (score < 0.35) return 'NONE';
    if (score < 0.65) return 'SOFT';
    if (score < 0.85) return 'HARD';
    return 'CRITICAL';
}

function getRouting(level: ConflictLevel): ConflictDetectorOutput['routing'] {
    switch (level) {
        case 'NONE':     return 'PROCEED_TO_ARBITER';
        case 'SOFT':     return 'PROCEED_WITH_CAUTION';
        case 'HARD':     return 'TRIGGER_SECONDARY_INSPECTION';
        case 'CRITICAL': return 'ESCALATE_TO_AGRONOMIST';
    }
}

function buildCautionNote(type: ConflictType, vision: VisionExpertOutput, env: EarthEngineContext, bio: BiocontrolContext): string {
    switch (type) {
        case 'VISION_VS_ENVIRONMENT':
            return `Visual diagnosis (${vision.disease}) is inconsistent with current environmental conditions.`;
        case 'BIOCONTROL_OVERRIDE':
            return `Beneficial insects detected (${bio.families_present.join(', ')}). Any intervention risks harming the natural predator population.`;
        case 'LOW_CONFIDENCE_VISION':
            return `Vision confidence is low. Recommendation will be conservative.`;
        case 'COMPOUND_STRESS':
            return `Multiple stress factors active simultaneously.`;
        default:
            return `Mild signal conflict detected. Proceeding with enhanced caution.`;
    }
}
