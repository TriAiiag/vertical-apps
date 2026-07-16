import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';

export interface ClusterConfig {
    id: string;
    name: string;
    country_code: string;
    currency_code: string;
    timezone: string;
    language_tier: string;
    payment_provider: 'razorpay' | 'mpesa' | 'stripe';
}

const DEFAULT_CLUSTER_ID = '550e8400-e29b-41d4-a716-446655440000'; // Narpala

/**
 * 🌍 CLUSTER CONTEXT RESOLVER
 * Resolves the tenant (cluster) for the current request.
 *
 * 🔒 PATCH 7 v2: Cluster is derived from the authenticated user's farmers.cluster_id,
 * NOT from the request header. The header is completely ignored.
 * - Authenticated farmer with cluster_id → returns farmer's cluster
 * - Authenticated farmer without cluster_id (new) → returns DEFAULT_CLUSTER_ID
 * - Anonymous (no userId) → returns DEFAULT_CLUSTER_ID
 */
export async function getClusterContext(req?: NextRequest, userId?: string | null): Promise<ClusterConfig> {
    // 🔒 PATCH 7 v2: X-Cluster-ID header is COMPLETELY IGNORED.
    // Cluster is derived from the authenticated user's farmers.cluster_id.

    let resolvedClusterId = DEFAULT_CLUSTER_ID;

    // If we have an authenticated user, try to resolve their cluster from the DB
    if (userId) {
        const supabase = getSupabaseServerAdmin();
        const { data: farmer, error: farmerError } = await supabase
            .from('farmers')
            .select('cluster_id')
            .eq('user_id', userId)
            .maybeSingle();

        if (farmerError) {
            console.error('[ClusterContext] Database error resolving farmer cluster:', farmerError.message);
            // Fail closed to default — don't throw (would break the request)
        } else if (farmer?.cluster_id) {
            resolvedClusterId = farmer.cluster_id;
        }
        // If farmer has no cluster_id (new farmer during onboarding), keep DEFAULT_CLUSTER_ID
    }

    // Query the clusters table to get full config
    const supabase = getSupabaseServerAdmin();
    const { data: cluster, error } = await supabase
        .from('clusters')
        .select('*')
        .eq('id', resolvedClusterId)
        .eq('is_active', true)
        .single();

    if (error || !cluster) {
        console.warn(`[ClusterContext] Failed to resolve cluster ${resolvedClusterId}, falling back to default.`);
        return {
            id: DEFAULT_CLUSTER_ID,
            name: 'Narpala Cluster',
            country_code: 'IN',
            currency_code: 'INR',
            timezone: 'Asia/Kolkata',
            language_tier: 'te',
            payment_provider: 'razorpay'
        };
    }

    return cluster as ClusterConfig;
}
