import { 
  OfflineSyncStatus, 
  HumanReviewStatus, 
  EvidenceFreshness, 
  VerificationSource, 
  IdempotencyState, 
  ListingSafetyState 
} from './types';

export const SCAN_STATES: Record<string, OfflineSyncStatus> = {
  CAPTURED: 'captured',
  QUEUED: 'queued',
  AWAITING_CONNECTION: 'awaiting_connection',
  SYNCED: 'synced',
  REVIEWED: 'reviewed',
  FAILED_RETRYABLE: 'failed_retryable'
};

export const REVIEW_STATES: Record<string, HumanReviewStatus> = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  RE_SCAN_REQUESTED: 'RE_SCAN_REQUESTED',
  SLA_BREACHED: 'SLA_BREACHED'
};

export const FRESHNESS: Record<string, EvidenceFreshness> = {
  FRESH: 'fresh',
  STALE: 'stale',
  UNKNOWN: 'unknown'
};

export const VERIFICATION_SOURCES: Record<string, VerificationSource> = {
  ARBITER: 'arbiter',
  HUMAN: 'human',
  ESCALATED: 'escalated'
};

export const IDEMPOTENCY_STATES: Record<string, IdempotencyState> = {
  NEW: 'new',
  REPLAYED: 'replayed',
  CONSUMED: 'consumed'
};

export const LISTING_SAFETY_STATES: Record<string, ListingSafetyState> = {
  SAFE: 'SAFE',
  MONITOR: 'MONITOR',
  UNSAFE: 'UNSAFE',
  PENDING_REVIEW: 'PENDING_REVIEW'
};
