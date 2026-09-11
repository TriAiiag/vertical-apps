import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { withCronLock } from '@/lib/cron/with-cron-lock';
import { rpcWithPolicy } from '@/lib/resilience/policies';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const guard = await requireCronSecret(req);
    if (guard) return guard;

    const result = await withCronLock('payment-expiry', 60, async () => {
        const supabase = getSupabaseServerAdmin();
        const { error } = await rpcWithPolicy('expire_unpaid_orders', () =>
            supabase.rpc('expire_unpaid_orders')
        );

        if (error) {
            console.error('[PaymentExpiry Cron] RPC failed:', error);
            return apiError(error.message);
        }

        return apiSuccess({ ran_at: new Date().toISOString() });
    });

    return result || apiSuccess({ message: 'Skipped - already running' });
}
