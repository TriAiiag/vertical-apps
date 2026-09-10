import { NextRequest } from "next/server";
import { withCronMonitoring } from "@/lib/cron-monitoring";
import { withCronLock } from "@/lib/cron/with-cron-lock";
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

        // withCronLock returns null when a concurrent run holds the lock —
        // that is a healthy observation, not a failure.
        if (!result) {
            return {
                success: true,
                status: 'locked',
                message: 'Concurrent DLQ monitor job active',
            };
        }
        return result;
    });
}

export async function GET(req: NextRequest) {
    return handleDLQMonitor(req);
}

export async function POST(req: NextRequest) {
    return handleDLQMonitor(req);
}
