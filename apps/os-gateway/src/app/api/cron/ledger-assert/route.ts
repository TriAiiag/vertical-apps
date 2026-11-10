import { NextResponse, NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { withCronLock, flagReleaseUncertainResponse, alertReleaseUncertain } from '@/lib/cron/with-cron-lock';
import posthogNodeClient from '@/lib/posthog-node';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const guard = await requireCronSecret(req);
    if (guard) return guard;

    const result = await withCronLock('ledger-assert', 300, async () => {
        const supabase = getSupabaseServerAdmin();
        
        // Double-entry ledger integrity — SUM(debits) must == SUM(credits)
        // Note: amount might be stored as integer (paise). We check absolute delta.
        // We can execute this via RPC if possible, but since we don't know if an RPC exists, 
        // we'll fetch aggregated data using the Supabase PostgREST API or raw SQL.
        // Actually, Supabase JS client doesn't support raw SQL out of the box without RPC.
        // Let's create an RPC or fetch the SUMs via PostgREST if it's small, 
        // but for a ledger, it can be huge.
        // Let's assume an RPC `get_ledger_imbalance` or fallback to fetching stats.
        
        // Let's try calling a generic RPC for ledger imbalance, or if we can't,
        // we'll just log that this requires a DB migration for the RPC.
        const { data, error } = await supabase.rpc('get_ledger_imbalance');
        
        if (error) {
            // Since we're adding this new feature, the RPC might not exist yet.
            // Let's fail gracefully and alert that the migration is needed.
            console.error('[LedgerAssert] Failed to execute get_ledger_imbalance RPC. Ensure the SQL migration is applied.', error);
            
            // As a fallback for the sake of the plan, we'll try to calculate it in memory
            // ONLY IF the table is small enough, but it's dangerous. Better to just error.
            return apiError('RPC get_ledger_imbalance missing or failed: ' + error.message);
        }

        const delta = data || 0;

        if (delta > 0) {
            console.error(`[LedgerAssert] CRITICAL: Ledger imbalance detected. Delta = ${delta}`);
            
            if (posthogNodeClient) {
                posthogNodeClient.capture({
                    distinctId: 'system-cron',
                    event: 'ledger_imbalance_detected',
                    properties: { delta }
                });
            }
            
            return apiError(`Ledger imbalance detected: ${delta}`, 500);
        }

        return apiSuccess({ ran_at: new Date().toISOString(), delta: 0, status: 'balanced' });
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
        console.error('[LedgerAssert] cron lock acquisition (Redis) failed:', result.error);
        return apiError('Cron lock acquisition failed (Redis unavailable)', 503);
    }
    if (result.status === 'handler-failed') {
        const err = result.error instanceof Error ? result.error : undefined;
        if (result.releaseError) {
            console.error('[LedgerAssert] lock release ALSO failed after handler failure:', result.releaseError);
        }
        console.error('[LedgerAssert] cron handler failed:', err ?? result.error);
        return apiError(`Cron handler failed: ${err?.message ?? String(result.error)}`, 500);
    }
    // completed-release-uncertain: the business work completed — return its
    // real response, flagged. No replay: the TTL is the fallback expiry.
    console.error(
        '[LedgerAssert] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
        result.releaseError
    );
    flagReleaseUncertainResponse(result.value);
    // AG review C2 on PR #159: release uncertainty on direct routes
    // must be durably alertable — stdout alone is ephemeral and Vercel
    // Cron drops response headers. Warning-level Sentry capture, same
    // semantics as the monitored wrapper (withCronMonitoring).
    await alertReleaseUncertain('ledger-assert', result.releaseError);
    return result.value;
}
