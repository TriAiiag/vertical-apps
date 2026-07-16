import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    try {
        const unauthorized = await requireCronSecret(req);
        if (unauthorized) return unauthorized;

        const supabase = getSupabaseServerAdmin();
        const now = new Date().toISOString();

        // 🛡️ REVENUE & SAFETY PROTECTION: Auto-delist products with stale media (e.g., > 24h old in peak crop season)
        const { data: stales, error: fetchError } = await supabase
            .from('products')
            .update({ is_active: false, arbiter_status: 'STALE_MEDIA' })
            .lt('media_stale_at', now)
            .eq('is_active', true)
            .select('id, name');

        if (fetchError) {
            console.error('[Cron] Media Enforcer Fetch Error:', fetchError);
            return apiError(fetchError.message);
        }

        console.warn(`[Cron] Media Enforcer: Delisted ${stales?.length || 0} products.`);
        
        return apiSuccess({ 
            delisted_count: stales?.length || 0,
            delisted_items: stales 
        });

    } catch (err) {
        console.error('[Cron] Unexpected Error:', err);
        return apiError('Internal Error');
    }
}
