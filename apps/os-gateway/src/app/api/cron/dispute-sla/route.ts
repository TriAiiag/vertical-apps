import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const guard = await requireCronSecret(req);
    if (guard) return guard;

    const supabase = getSupabaseServerAdmin();
    const { error } = await supabase.rpc('escalate_sla_breached_disputes');

    if (error) {
        console.error('[DisputeSLA Cron] RPC failed:', error);
        return apiError(error.message);
    }

    return apiSuccess({ ran_at: new Date().toISOString() });
}
