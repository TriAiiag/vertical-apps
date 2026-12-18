import { NextResponse, NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireCronSecret } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { withCronLock, flagReleaseUncertainResponse, alertReleaseUncertain } from "@/lib/cron/with-cron-lock";
import posthogNodeClient from "@/lib/posthog-node";

export const dynamic = "force-dynamic";

/**
 * Payout Reconciliation Cron
 * 
 * Invariants:
 * 1. Protected by timing-safe requireCronSecret.
 * 2. Protected by distributed Redis mutex withCronLock.
 * 3. Mandates database-level idempotency_key on all reconciliation writes.
 * 4. Queries stale pending/initiated payouts (> 30 mins) and emits telemetry.
 */
async function handlePayoutReconciliation(req: NextRequest) {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const result = await withCronLock("cron:payout-reconciliation", 300, async () => {
        const supabase = getSupabaseServerAdmin();
        const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

        // 1. Query stale payouts that might be stuck or unconfirmed
        const { data: stalePayouts, error: fetchError } = await supabase
            .from("escrow_ledger")
            .select("id, order_id, amount, status, metadata, created_at")
            .eq("type", "PAYOUT")
            .in("status", ["INITIATED", "PROCESSING"])
            .lt("created_at", thirtyMinutesAgo)
            .limit(50);

        if (fetchError) {
            console.error("[PayoutReconciliation] Failed to query stale payouts:", fetchError);
            return apiError("Database query failed: " + fetchError.message, 500);
        }

        const flaggedCount = stalePayouts?.length || 0;

        if (flaggedCount > 0 && stalePayouts) {
            console.warn(`[PayoutReconciliation] Found ${flaggedCount} stale payout transactions requiring reconciliation.`);

            // Record reconciliation audit trail with DB-level idempotency.
            // Key is scoped to payout.id + UTC date so re-runs within the
            // same cron cycle produce the same key and remain idempotent.
            const runDate = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
            for (const payout of stalePayouts) {
                const idempotencyKey = `rec_${payout.id}_${runDate}`;
                const existingMeta = (payout.metadata && typeof payout.metadata === 'object') ? payout.metadata : {};

                const { error: updateError } = await supabase
                    .from("escrow_ledger")
                    .update({
                        metadata: {
                            ...existingMeta,
                            reconciliation_checked_at: new Date().toISOString(),
                            idempotency_key: idempotencyKey,
                            reconciliation_flag: "STALE_AWAITING_GATEWAY_SYNC"
                        }
                    })
                    .eq("id", payout.id);

                if (updateError) {
                    console.error(`[PayoutReconciliation] Failed to update payout ${payout.id}:`, updateError);
                }
            }

            if (posthogNodeClient) {
                posthogNodeClient.capture({
                    distinctId: "system-cron",
                    event: "payout_reconciliation_flagged",
                    properties: {
                        flaggedCount,
                        payoutIds: stalePayouts.map((p: { id: string }) => p.id),
                        ranAt: new Date().toISOString()
                    }
                });
            }
        }

        return apiSuccess({
            status: "reconciliation_complete",
            stalePayoutsCount: flaggedCount,
            ranAt: new Date().toISOString()
        });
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
        console.error('[PayoutReconciliation] cron lock acquisition (Redis) failed:', result.error);
        return apiError('Cron lock acquisition failed (Redis unavailable)', 503);
    }
    if (result.status === 'handler-failed') {
        const err = result.error instanceof Error ? result.error : undefined;
        if (result.releaseError) {
            console.error('[PayoutReconciliation] lock release ALSO failed after handler failure:', result.releaseError);
        }
        console.error('[PayoutReconciliation] cron handler failed:', err ?? result.error);
        return apiError(`Cron handler failed: ${err?.message ?? String(result.error)}`, 500);
    }
    // completed-release-uncertain: the business work completed — return its
    // real response, flagged. No replay: the TTL is the fallback expiry.
    console.error(
        '[PayoutReconciliation] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
        result.releaseError
    );
    flagReleaseUncertainResponse(result.value);
    // AG review C2 on PR #159: release uncertainty on direct routes
    // must be durably alertable — stdout alone is ephemeral and Vercel
    // Cron drops response headers. Warning-level Sentry capture, same
    // semantics as the monitored wrapper (withCronMonitoring).
    await alertReleaseUncertain('cron:payout-reconciliation', result.releaseError);
    return result.value;
}

export async function GET(req: NextRequest) {
    return handlePayoutReconciliation(req);
}

export async function POST(req: NextRequest) {
    return handlePayoutReconciliation(req);
}
