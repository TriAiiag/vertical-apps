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
 */
export async function getClusterContext(req: NextRequest): Promise<ClusterConfig> {
    const clusterId = req.headers.get('X-Cluster-ID') || DEFAULT_CLUSTER_ID;
    
    // In production, we'd use a Redis cache (Upstash) to avoid DB hits on every request.
    // For now, we query the clusters table.
    const supabase = getSupabaseServerAdmin();
    const { data: cluster, error } = await supabase
        .from('clusters')
        .select('*')
        .eq('id', clusterId)
        .eq('is_active', true)
        .single();

    if (error || !cluster) {
        console.warn(`[ClusterContext] Failed to resolve cluster ${clusterId}, falling back to default.`);
        // Fallback to Narpala if requested cluster is missing/inactive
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
