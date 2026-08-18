import { getSupabase } from "../supabase";

/**
 * PHASE 4.9: TRUST HANDSHAKE ENGINE
 * Manages peer-to-peer batch transfers and 'Natural' badge continuity.
 */

export interface TrustToken {
    id: string;
    senderId: string;
    batchId: string;
    timestamp: number;
    signature: string;
}

import { generateHMAC } from "../os/digital-notary";

/**
 * Generates a non-transferable P2P trust token.
 */
export async function generateHandshakeToken(senderId: string, batchId: string): Promise<TrustToken> {
    const timestamp = Date.now();
    const payload = `${senderId}:${batchId}:${timestamp}`;
    const secret = process.env.NOTARY_HMAC_SECRET || 'fallback_secret_only_for_tests';
    const signature = await generateHMAC(secret, payload);

    return {
        id: Math.random().toString(36).substring(2, 9),
        senderId,
        batchId,
        timestamp,
        signature
    };
}

/**
 * Verifies the handshake and returns the trust status.
 */
export async function verifyHandshake(token: TrustToken, receiverId: string): Promise<{ success: boolean; badgeTransferred: boolean; reason: string }> {
    const supabase = getSupabase();

    // 1. Verify Sender Status
    const { data: sender } = await supabase
        .from('ai_security_policies')
        .select('policy_type')
        .eq('id', token.senderId)
        .single() as { data: { policy_type: string } | null };

    // 2. Verify Receiver Status
    const { data: receiver } = await supabase
        .from('ai_security_policies')
        .select('policy_type')
        .eq('id', receiverId)
        .single() as { data: { policy_type: string } | null };

    // 3. Sovereign Consensus Logic (Phase 4.9b "Hard-Lock" Patch)
    if (sender?.policy_type === 'MASTER_VERIFIED' && receiver?.policy_type === 'MASTER_VERIFIED') {
        return {
            success: true,
            badgeTransferred: true,
            reason: "Handshake verified. Sovereign Badge remains active."
        };
    }

    return {
        success: false,
        badgeTransferred: false,
        reason: "HANDSHAKE_DENIED: Both parties must complete Plot Verification (Fence-Walk) before P2P transfer is permitted."
    };
}

/**
 * PHASE 4.9.1: VITALITY PULSE ENGINE
 * Calculates the 'Heartbeat' status based on scan frequency.
 */
export function getVitalityPulseStatus(lastScanTimestamp: number): { status: 'ACTIVE' | 'DECAYING' | 'INACTIVE'; hoursSince: number } {
    const now = Date.now();
    const diffHours = Math.floor((now - lastScanTimestamp) / (1000 * 60 * 60));

    if (diffHours <= 48) {
        return { status: 'ACTIVE', hoursSince: diffHours };
    } else if (diffHours <= 96) {
        return { status: 'DECAYING', hoursSince: diffHours };
    }
    return { status: 'INACTIVE', hoursSince: diffHours };
}
