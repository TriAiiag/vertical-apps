import { NextRequest } from "next/server";
import { requireCronSecret } from "@/lib/security/route-guards";
import { apiSuccess } from "@/lib/api-utils";
import {
    getBaseline,
    formatBaseline,
    sampleCount,
    MAX_SAMPLES,
} from "@/lib/resilience/report-only";

export const dynamic = "force-dynamic";

/**
 * GAP-5 — Phase-0 baseline harvest route (skeptic Turn 6 directive, 2026-09-13).
 *
 * The report-only recorder (lib/resilience/report-only.ts) feeds
 * `recordPolicySample` on every policy execution in EITHER mode, but until
 * this route its output had ZERO production callers — samples accrued per
 * warm instance and were never rendered (gap-register.md GAP-5; the M-4
 * calibration therefore ran the harness form). This route is the production
 * harvest path the recorder header historically promised:
 *
 *   GET /api/chaos/baseline   (CRON_SECRET-guarded, read-only)
 *
 * AUTH — `requireCronSecret`: the canonical timing-safe bearer guard with
 * audit-logging on failure (same guard chain as the cron lanes). The
 * skeptic's directive offered "CRON_SECRET or service_role"; CRON_SECRET is
 * chosen because the route is read-only with zero DB access — service_role
 * would be firepower without purpose.
 *
 * HONEST SCOPE — the response is PER-WARM-INSTANCE: the recorder is an
 * in-memory ring buffer (capacity MAX_SAMPLES) inside THIS process, the
 * documented serverless reality (breaker state itself is per-instance; see
 * gap-register's cross-instance caveat). A fleet baseline therefore means
 * fanning harvests across warm instances (or the future structured-log
 * vehicle). `instance_uptime_s` tells the operator how long this instance
 * has been accumulating — the honest length of the measurement window.
 *
 * NON-DESTRUCTIVE — GET never clears the buffer; the ring self-evicts at
 * MAX_SAMPLES. Harvest-then-clear was deliberately NOT implemented (it
 * would silently shrink every other instance's view of the window).
 *
 * NOT a scheduled cron — deliberately absent from vercel.json: this is an
 * operator-invoked, on-demand harvest. Registering it would write a
 * cron_runs row per manual call and pollute the cron health lanes.
 */
export async function GET(req: NextRequest) {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    return apiSuccess({
        generated_at: new Date().toISOString(),
        scope: "per-warm-instance",
        instance_uptime_s: Math.round(process.uptime()),
        samples: sampleCount(),
        capacity: MAX_SAMPLES,
        baselines: getBaseline(),
        markdown: formatBaseline(),
    });
}
