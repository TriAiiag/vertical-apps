import { TrustEnvelope, ListingSafetyState } from '@jayeone/shared-logic';

export function evaluateListingReadiness(envelope: TrustEnvelope): ListingSafetyState {
    if (!envelope.safe_for_listing) {
        if (!envelope.gps_verified || !envelope.live_capture_verified) {
            return 'UNSAFE';
        }
        if (envelope.confidence < 75) {
            return 'PENDING_REVIEW';
        }
        return 'MONITOR';
    }

    if (envelope.market_grade === 'A' || envelope.market_grade === 'B') {
        return 'SAFE';
    }

    return 'MONITOR';
}
