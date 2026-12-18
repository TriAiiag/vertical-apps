import { NextResponse, NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { withCronLock, flagReleaseUncertainResponse, alertReleaseUncertain } from '@/lib/cron/with-cron-lock';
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

    // WO-CRON-TRUTH-001 (#158): every lock outcome is explicit now — a bare
    // null no longer exists (see CronLockOutcome in with-cron-lock.ts).
    if (result.status === 'completed') {
        return result.value;
    }
    if (result.status === 'skipped-lock-busy') {
        // HTTP 200 for scheduler compatibility; the body states the skip —
        // NOT a business success (AG review G-1 on PR #159: WO §3 requires a
        // lock-busy skip to be NON-success so external callers inspecting
        // body.success do not record a completed run for work that never ran).
        return NextResponse.json(
            {
                success: false,
                skipped: true,
                status: 'LOCKED',
                message: 'Concurrent job is active — this invocation performed no business work',
            },
            { status: 200 }
        );
    }
    if (result.status === 'acquire-failed') {
        console.error('[PaymentExpiry] cron lock acquisition (Redis) failed:', result.error);
        return apiError('Cron lock acquisition failed (Redis unavailable)', 503);
    }
    if (result.status === 'handler-failed') {
        const err = result.error instanceof Error ? result.error : undefined;
        if (result.releaseError) {
            console.error('[PaymentExpiry] lock release ALSO failed after handler failure:', result.releaseError);
        }
        console.error('[PaymentExpiry] cron handler failed:', err ?? result.error);
        return apiError(`Cron handler failed: ${err?.message ?? String(result.error)}`, 500);
    }
    // completed-release-uncertain: the business work completed — return its
    // real response, flagged. No replay: the TTL is the fallback expiry.
    console.error(
        '[PaymentExpiry] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
        result.releaseError
    );
    flagReleaseUncertainResponse(result.value);
    // AG review C2 on PR #159: release uncertainty on direct routes
    // must be durably alertable — stdout alone is ephemeral and Vercel
    // Cron drops response headers. Warning-level Sentry capture, same
    // semantics as the monitored wrapper (withCronMonitoring).
    await alertReleaseUncertain('payment-expiry', result.releaseError);
    return result.value;
}
