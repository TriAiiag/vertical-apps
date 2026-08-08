import { TrustEnvelope, IdempotencyState, EvidenceFreshness, VerificationSource } from '@jayeone/shared-logic';
import { ARBITER_THRESHOLDS } from '@/lib/config/arbiter-thresholds';

export interface TrustEvaluationInput {
    confidence: number;
    affectedArea: number;
    isGpsVerified: boolean;
    isLiveCapture: boolean;
    idempotencyState: IdempotencyState;
    evidenceFreshness: EvidenceFreshness;
    verificationSource: VerificationSource;
    isOnboardingComplete: boolean;
}

export function evaluateTrust(input: TrustEvaluationInput): TrustEnvelope {
    const {
        confidence,
        affectedArea,
        isGpsVerified,
        isLiveCapture,
        idempotencyState,
        evidenceFreshness,
        verificationSource,
        isOnboardingComplete
    } = input;

    // Deterministic listing safety logic
    const isSafe = (
        isGpsVerified && 
        isLiveCapture && 
        isOnboardingComplete &&
        confidence >= ARBITER_THRESHOLDS.MIN_LISTING_CONFIDENCE && 
        affectedArea < 10 &&
        idempotencyState !== 'replayed'
    );

    // Graded trust system
    let marketGrade: 'A' | 'B' | 'C' | null = null;
    if (isSafe) {
        if (confidence >= ARBITER_THRESHOLDS.GRADE_A_CONFIDENCE && affectedArea < ARBITER_THRESHOLDS.GRADE_A_MAX_AFFECTED_PCT) marketGrade = 'A';
        else if (confidence >= ARBITER_THRESHOLDS.GRADE_B_CONFIDENCE && affectedArea < ARBITER_THRESHOLDS.GRADE_B_MAX_AFFECTED_PCT) marketGrade = 'B';
        else marketGrade = 'C';
    }

    return {
        safe_for_listing: isSafe,
        confidence,
        market_grade: marketGrade,
        gps_verified: isGpsVerified,
        session_verified: true, // Assuming this is called after successful session consumption
        live_capture_verified: isLiveCapture,
        evidence_freshness: evidenceFreshness,
        verification_source: verificationSource,
        idempotency_state: idempotencyState,
        farmer_friendly_rejection: !isSafe ? buildRejectionReason(input) : null
    };
}

function buildRejectionReason(input: TrustEvaluationInput): string {
    if (!input.isOnboardingComplete) return "Profile incomplete. Please finish onboarding.";
    if (!input.isGpsVerified) return "GPS mismatch. Scan must be taken within your farm boundary.";
    if (!input.isLiveCapture) return "Gallery uploads are not allowed for market verification.";
    if (input.affectedArea >= 10) return "Detected crop issues exceed marketplace safety thresholds.";
    if (input.confidence < ARBITER_THRESHOLDS.MIN_LISTING_CONFIDENCE) return "Scan quality insufficient for definitive verification.";
    return "Verification failed. Please ensure clear lighting and focus.";
}
