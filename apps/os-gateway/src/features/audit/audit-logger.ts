import { captureAIEvent } from '@/lib/posthog-node';

export type AuditEventType = 
    | 'scan_received' 
    | 'session_consumed' 
    | 'trust_assigned' 
    | 'listing_gated' 
    | 'dispute_event';

export async function logAuditEvent(farmerId: string, event: AuditEventType, metadata: Record<string, any>) {
    // Logged to PostHog below
    
    // Wire to PostHog for production observability
    await captureAIEvent(farmerId, `audit_${event}`, {
        ...metadata,
        timestamp: new Date().toISOString(),
        system: 'os-gateway-audit'
    }).catch(e => console.error('[Audit-Log] Telemetry failed:', e));
}
