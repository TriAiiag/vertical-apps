import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireAdminSession } from '@/lib/security/route-guards';
import { parseAndValidateJson, z } from '@/lib/security/validation';
import { apiSuccess, apiError } from '@/lib/api-utils';

const clusterOnboardSchema = z.object({
    name:           z.string().min(2),
    country_code:   z.string().length(2),
    currency_code:  z.string().length(3),
    timezone:       z.string().min(1),
    language_tier:  z.string().min(2),
    payment_provider: z.enum(['razorpay', 'mpesa', 'stripe']),
}).strict();

/**
 * 🚀 CLUSTER ONBOARDING (Self-Serve)
 * Allows a new organization/NGO to initialize a regional cluster.
 */
export async function POST(req: NextRequest) {
    // 🛡️ Ensure only Jayeone Global Admins can onboard new clusters (for now)
    const guard = await requireAdminSession(req);
    if (guard instanceof NextResponse) return guard;

    try {
        const validation = await parseAndValidateJson(req, clusterOnboardSchema);
        if ('response' in validation) return validation.response;

        const supabase = getSupabaseServerAdmin();
        const { data: cluster, error } = await supabase
            .from('clusters')
            .insert({
                ...validation.data,
                is_active: true
            })
            .select()
            .single();

        if (error) {
            console.error('[ClusterOnboard] DB Error:', error);
            return apiError('Failed to initialize cluster.');
        }

        return apiSuccess({ 
            clusterId: cluster.id,
            message: `Cluster "${cluster.name}" is now live.` 
        });

    } catch (err) {
        console.error('[ClusterOnboard] Unexpected error:', err);
        return apiError('Internal server error.');
    }
}
