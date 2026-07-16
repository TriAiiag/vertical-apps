export const CONTRACT_VERSION = '2.0.0';

export type OfflineSyncStatus = 'captured' | 'queued' | 'awaiting_connection' | 'synced' | 'reviewed' | 'failed_retryable';
export type HumanReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RE_SCAN_REQUESTED' | 'SLA_BREACHED' | 'PENDING_IMAGE_SYNC';
export type EvidenceFreshness = 'fresh' | 'stale' | 'unknown';
export type VerificationSource = 'arbiter' | 'human' | 'escalated';
export type IdempotencyState = 'new' | 'replayed' | 'consumed';
export type ListingSafetyState = 'SAFE' | 'MONITOR' | 'UNSAFE' | 'PENDING_REVIEW';

export interface HarvestPayload {
    id: string;
    timestamp: number;
    images: string[]; // Base64 array, images[0] is the primary
    notes: string;
    actionTag?: string;
    lat: number;
    lng: number;
    cropName: string;
    status: OfflineSyncStatus;
    retry_count?: number; // Phase 2B: Prevent infinite retry loops
    whisper_note?: string; // Phase 5: Raw audio transcript from Whisper
    is_live_capture?: boolean;
    metadata?: {
        quality_flag?: 'high' | 'low';
        vision_model?: string;
        correlation_id?: string;
        [key: string]: any;
    };
}

export interface DiseaseAnalysis {
    disease_name: string;
    confidence: number;
    urgency: 'low' | 'medium' | 'high';
    suggestion: string;
    remedy: string;
    isOfflineHonest?: boolean;
}

export interface FarmerProfile {
    farmer_id: string;
    language: string;
    ppe_availability: string;
    market?: string;
}

export type ArbiterFlowType = 'VISION' | 'TEXT' | 'SECONDARY';

export interface ArbiterRequestBase {
    flow_type: ArbiterFlowType;
    sync_id: string;
    farmer_profile: FarmerProfile;
}

export interface ArbiterVisionRequest extends ArbiterRequestBase {
    flow_type: 'VISION';
    images: string[];
    lat: number;
    lng: number;
    crop_name: string;
    notes?: string;
    is_live_capture?: boolean;
    session_token?: string;
    crops?: string[];
    whisper_note?: string;
    override_reason?: string;
}

export interface ArbiterTextRequest extends ArbiterRequestBase {
    flow_type: 'TEXT';
    whisper_note: string;
    crop_name?: string;
    override_reason?: string;
}

export interface ArbiterSecondaryRequest extends ArbiterRequestBase {
    flow_type: 'SECONDARY';
    secondary_answers: Record<string, string>;
    crop_name: string;
    override_reason?: string;
}

/**
 * The raw request sent from the Native App to the OS Gateway.
 */
export type ArbiterClientRequest = 
    | ArbiterVisionRequest 
    | ArbiterTextRequest 
    | ArbiterSecondaryRequest;

/**
 * The internal request used within the OS Gateway features.
 * Contains verification results added by the Security/Verification services.
 */
export type ArbiterInternalRequest = ArbiterClientRequest & {
    gps_verified?: boolean;
    session_verified?: boolean;
    live_capture_verified?: boolean;
    evidence_freshness?: EvidenceFreshness;
};

// Main type for the Gateway
export type ArbiterRequest = ArbiterInternalRequest;

import { OrderStatus } from './order-status';

export interface OrderHistoryItem {
    id: string;
    created_at: string;
    status: OrderStatus;
    total_amount: number;
    items?: any[];
    farmer_tip?: number;
}

export interface TrustEnvelope {
    safe_for_listing: boolean;
    farmer_friendly_rejection?: string | null;
    confidence: number;
    market_grade?: 'A' | 'B' | 'C' | null;
    recovery_steps?: string | null;
    gps_verified: boolean;
    session_verified: boolean;
    live_capture_verified: boolean;
    evidence_freshness: EvidenceFreshness;
    verification_source: VerificationSource;
    idempotency_state: IdempotencyState;
}

export interface ArbiterResponse {
    id: string;
    status: 'MONITOR' | 'INTERVENE' | 'REJECT';
    confidence: number;
    final_diagnosis: string;
    affected_area_pct?: number;
    disease?: string;
    pattern_type?: string;
    diagnosis_basis?: string;
    intervention?: {
        formulation_ref: string;
        [key: string]: any;
    } | null;
    recheck_schedule?: {
        hours: number;
        trigger: string;
    } | null;
    farmer_message: string;
    arbiter_reasoning?: string[];
    escalation_flag?: boolean;
    human_review_required?: boolean;
    rule_engine_status?: string;
    prompt_version?: string;
    latency_ms?: number;
    safe_for_listing?: boolean;
    farmer_friendly_rejection?: string | null;
    market_grade?: 'A' | 'B' | 'C' | null;
    fraud_details?: string | null;
    review_status?: HumanReviewStatus;
    reviewer_notes?: string | null;
    trust_envelope?: TrustEnvelope;
    acoustic_note?: string; // Phase 5: Refined farmer note for trust storytelling
}
