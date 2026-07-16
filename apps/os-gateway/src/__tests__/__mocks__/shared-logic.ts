/**
 * Mock: @jayeone/shared-logic
 *
 * Provides type-compatible stubs for the shared-logic package so that
 * unit tests never depend on the real package being built or linked.
 */

// ─── Contract Version ───────────────────────────────────────────────
export const CONTRACT_VERSION = '2.0.0';

// ─── Type Aliases (string unions) ───────────────────────────────────
export type OfflineSyncStatus = 'synced' | 'pending' | 'conflict';
export type HumanReviewStatus = 'pending' | 'approved' | 'rejected' | 'escalated';
export type EvidenceFreshness = 'live' | 'recent' | 'stale';
export type VerificationSource = 'on_device' | 'cloud' | 'arbiter';
export type IdempotencyState = 'fresh' | 'replayed' | 'expired';
export type ListingSafetyState = 'safe' | 'unsafe' | 'review_required';
export type ArbiterFlowType = 'standard' | 'expedited' | 'manual_review';

// ─── Core Interfaces ────────────────────────────────────────────────
export interface TrustEnvelope {
    safe_for_listing: boolean;
    confidence: number;
    market_grade: 'A' | 'B' | 'C' | null;
    gps_verified: boolean;
    session_verified: boolean;
    live_capture_verified: boolean;
    evidence_freshness: EvidenceFreshness;
    verification_source: VerificationSource;
    idempotency_state: IdempotencyState;
    farmer_friendly_rejection: string | null;
}

export interface HarvestPayload {
    farmerId: string;
    cropId: string;
    quantity: number;
    unit: string;
    capturedAt: string;
    gpsCoords: { lat: number; lng: number };
    imageHash: string;
    trustEnvelope: TrustEnvelope;
}

export interface FarmerProfile {
    id: string;
    name: string;
    phone: string;
    locale: string;
    onboardingComplete: boolean;
    farmBoundary: { lat: number; lng: number }[];
    verifiedAt: string | null;
}

export interface ArbiterRequest {
    flowType: ArbiterFlowType;
    payload: HarvestPayload;
    farmerProfile: FarmerProfile;
    sessionToken: string;
    requestedAt: string;
}

export interface ArbiterResponse {
    decision: 'approved' | 'rejected' | 'needs_review';
    trustEnvelope: TrustEnvelope;
    processingTimeMs: number;
    arbiterVersion: string;
}

// ─── Scouting Locales ───────────────────────────────────────────────
export const SCOUTING_LOCALES = {
    'en-IN': {
        trust: {
            purityProtocol: 'Purity Protocol',
            aiVerified: 'AI-scanned',
            highConfidence: 'High Confidence',
            verifiedStandard: 'Verified Standard',
            lastScan: 'Last Scan',
            trackSource: 'Track Source',
        },
    },
};
