import { requireCronSecret } from "@/lib/security/route-guards";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { NextResponse, NextRequest } from "next/server";
import { withCronLock, flagReleaseUncertainResponse, alertReleaseUncertain } from "@/lib/cron/with-cron-lock";

export async function GET(req: NextRequest) {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const result = await withCronLock('activate-payout-upi', 300, async () => {
        const supabase = getSupabaseServerAdmin();
        // 1. Find all farmers where payout_upi_change_requested_at < NOW() - 24 HOURS
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        
        const { data: readyUpdates } = await supabase
            .from('farmers')
            .select('id, payout_upi_pending')
            .not('payout_upi_pending', 'is', null)
            .lt('payout_upi_change_requested_at', twentyFourHoursAgo);

        if (!readyUpdates || readyUpdates.length === 0) {
            return NextResponse.json({ message: "No pending UPI updates ready." });
        }

        // 2. Apply updates
        let updated = 0;
        for (const farmer of readyUpdates) {
            await supabase
                .from('farmers')
                .update({
                    payout_upi_id: farmer.payout_upi_pending,
                    payout_upi_pending: null,
                    payout_upi_change_requested_at: null
                })
                .eq('id', farmer.id);
            updated++;
        }

        return NextResponse.json({ message: `Activated ${updated} UPI IDs.` });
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
        console.error('[ActivatePayoutUpi] cron lock acquisition (Redis) failed:', result.error);
        return NextResponse.json(
            { success: false, error: 'Cron lock acquisition failed (Redis unavailable)' },
            { status: 503 }
        );
    }
    if (result.status === 'handler-failed') {
        const err = result.error instanceof Error ? result.error : undefined;
        if (result.releaseError) {
            console.error('[ActivatePayoutUpi] lock release ALSO failed after handler failure:', result.releaseError);
        }
        console.error('[ActivatePayoutUpi] cron handler failed:', err ?? result.error);
        return NextResponse.json(
            { success: false, error: `Cron handler failed: ${err?.message ?? String(result.error)}` },
            { status: 500 }
        );
    }
    // completed-release-uncertain: the business work completed — return its
    // real response, flagged. No replay: the TTL is the fallback expiry.
    console.error(
        '[ActivatePayoutUpi] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
        result.releaseError
    );
    flagReleaseUncertainResponse(result.value);
    // AG review C2 on PR #159: release uncertainty on direct routes
    // must be durably alertable — stdout alone is ephemeral and Vercel
    // Cron drops response headers. Warning-level Sentry capture, same
    // semantics as the monitored wrapper (withCronMonitoring).
    await alertReleaseUncertain('activate-payout-upi', result.releaseError);
    return result.value;
}

