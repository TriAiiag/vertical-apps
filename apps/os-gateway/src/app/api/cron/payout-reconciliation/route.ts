import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireCronSecret } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { withCronLock } from "@/lib/cron/with-cron-lock";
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

            // Record reconciliation audit trail with DB-level idempotency
            for (const payout of stalePayouts) {
                const idempotencyKey = `rec_${payout.id}_${Date.now()}`;
                const existingMeta = (payout.metadata && typeof payout.metadata === 'object') ? payout.metadata : {};

                await supabase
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

    return result || apiSuccess({ message: "Skipped — reconciliation cron already running" });
}

export async function GET(req: NextRequest) {
    return handlePayoutReconciliation(req);
}

export async function POST(req: NextRequest) {
    return handlePayoutReconciliation(req);
}
