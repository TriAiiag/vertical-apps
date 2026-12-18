import { NextRequest } from "next/server";
import { withCronMonitoring } from "@/lib/cron-monitoring";
import { withCronLock } from "@/lib/cron/with-cron-lock";
// flagReleaseUncertainResponse is not called directly here: withCronMonitoring
// stamps X-Cron-Lock-Release: uncertain on the response for
// completed_release_uncertain outcomes (AG review G-4 on PR #159), alongside
// the CronResult body + cron_runs telemetry below.
import { getSupabaseServerAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * 🔐 SECURITY FIX (O-2, AUDIT-CORRECTED 2026-09-03): dlq-monitor wiring.
 *
 * This route is the canonical O-2 exemplar — it exhibited the exact
 * anti-pattern the Phase-7 migration header documents:
 *
 *   BEFORE (all branches of this route returned HTTP 200):
 *     • DB error  → apiSuccess({ status: "ERROR", ... })   → 200
 *     • DLQ alert → apiSuccess({ alert_active: true })     → 200
 *   Vercel's cron monitor and Sentry's cron integration both key off
 *   HTTP status → a failing DLQ monitor looked perfectly healthy.
 *
 *   AFTER (withCronMonitoring semantics):
 *     • success   → 200 + cron_runs row (status='success')
 *     • DB error  → 500 + cron_runs row (status='failed') + Sentry
 *     • alert     → 200 with alert_active true (an alert is a SUCCESSFUL
 *                   health observation — the DLQ cron itself did its job;
 *                   the alert is reported in the body and counted in
 *                   cron_runs.rows_affected for the ops dashboard)
 *
 * ALSO FIXED BY THIS BUNDLE: dlq-monitor was listed in the zip's health
 * table but NEVER SCHEDULED in vercel.json (a dead cron — verified: only
 * its own route file references it). The corrected vercel.json registers
 * it hourly.
 *
 * WRAPPING NOTE: withCronMonitoring already calls requireCronSecret; the
 * inner withCronLock (concurrency guard) is preserved by composition.
 */

async function handleDLQMonitor(req: NextRequest): Promise<Response> {
    return withCronMonitoring('dlq-monitor', req, async () => {
        const result = await withCronLock("cron:dlq-monitor", 300, async () => {
            const supabase = getSupabaseServerAdmin();
            const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

            const { count, error } = await supabase
                .from("webhook_dead_letter")
                .select("*", { count: "exact", head: true })
                .gte("created_at", oneHourAgo);

            if (error) {
                // 🔁 SHAPE CHANGE: was apiSuccess({status:"ERROR"}) → 200.
                // Now the handler throws → withCronMonitoring records
                // status='failed' + Sentry capture + HTTP 500.
                throw new Error(`DLQ count check failed: ${error.message}`);
            }

            const recentDeadLetters = count || 0;
            if (recentDeadLetters > 0) {
                console.warn(`[DLQ Monitor] ⚠️ Alert: ${recentDeadLetters} dead letter webhook events recorded in last hour.`);
            }

            return {
                success: true,
                status: 'success',
                recent_dead_letters_count: recentDeadLetters,
                alert_active: recentDeadLetters > 0,
                processed: recentDeadLetters,
            };
        });

        // WO-CRON-TRUTH-001 (#158): every lock outcome is explicit now — a
        // bare null no longer exists (see CronLockOutcome in
        // with-cron-lock.ts). Mapping per issue #158 §3: skip → 207 + partial
        // row; acquire/handler failures → thrown → 'failed' row + Sentry;
        // release-uncertain → 200 (work done, no replay) + partial row.
        if (result.status === 'completed') {
            return result.value;
        }
        if (result.status === 'skipped-lock-busy') {
            // success:false → withCronMonitoring persists 'partial' (NOT
            // 'success') + metadata.outcome + HTTP 207. The body states the
            // skip explicitly.
            return {
                success: false,
                skipped: true,
                status: 'skipped_lock_busy',
                outcome: 'skipped_lock_busy',
                digest_date: new Date().toISOString().slice(0, 10),
                message: 'Concurrent job is active — this invocation performed no business work',
            };
        }
        if (result.status === 'acquire-failed') {
            console.error('[DLQMonitor] cron lock acquisition (Redis) failed:', result.error);
            // Throw → withCronMonitoring records 'failed' + Sentry + HTTP 500.
            throw new Error(
                `Cron lock acquisition failed (Redis): ${result.error instanceof Error ? result.error.message : String(result.error)}`
            );
        }
        if (result.status === 'handler-failed') {
            if (result.releaseError) {
                console.error('[DLQMonitor] lock release ALSO failed after handler failure:', result.releaseError);
            }
            // Rethrow the ORIGINAL error — failure monitoring must see the
            // handler's own failure, never a Redis relabel.
            throw result.error;
        }
        // completed-release-uncertain: the business work completed. Return
        // its result (the handler's own success flag is carried through —
        // a resolved handler that internally flagged partial failure keeps
        // that truthfulness), with the release warning in body + telemetry.
        console.error(
            '[DLQMonitor] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
            result.releaseError
        );
        const handlerValue = result.value as Record<string, unknown>;
        return {
            ...handlerValue,
            success: (handlerValue.success ?? true) as boolean,
            handler_status: handlerValue?.status,
            status: 'completed_release_uncertain',
            outcome: 'completed_release_uncertain',
            warning: 'handler completed; Redis lock release failed — TTL fallback active (no replay)',
        };

    });
}

export async function GET(req: NextRequest) {
    return handleDLQMonitor(req);
}

export async function POST(req: NextRequest) {
    return handleDLQMonitor(req);
}
