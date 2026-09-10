import { NextRequest } from "next/server";
import { withCronMonitoring, checkCronHealth } from "@/lib/cron-monitoring";

export const dynamic = "force-dynamic";

/**
 * 🔐 SECURITY FIX (O-2, AUDIT-CORRECTED 2026-09-03): cron health meta-monitor.
 *
 * The Phase-7 zip shipped `checkCronHealth()` with NO consumer (infra
 * without integration). This route is its canonical wiring:
 *
 *   GET /api/cron/health-check  (cron-secret protected)
 *
 * AUTH: `withCronMonitoring` enforces `requireCronSecret` before any
 * handler logic runs — no valid cron-secret bearer, no execution.
 * (Same guard chain as every withCronMonitoring-wrapped route; noted
 * here so static architecture-gate scans see the guard, per the
 * dlq-monitor exemplar.)
 *
 * Registered in vercel.json as an HOURLY cron ("0 * * * *").
 *
 * Failure semantics (the whole point of O-2):
 *   - all crons healthy          → 200 { success: true, ... }
 *   - any alert                  → 207 { success: false, alerts: [...] }
 *   - health check itself broken → 500 (Sentry captureException)
 * Because the route is itself wrapped in withCronMonitoring, its own
 * heartbeat lands in cron_runs — a dead health-check shows up as
 * "health-check: STALE" in the NEXT-to-last resort, and Sentry's cron
 * monitor (which keys off HTTP status) is the last resort.
 */

export async function GET(req: NextRequest) {
    return withCronMonitoring('cron-health-check', req, checkCronHealth);
}

export async function POST(req: NextRequest) {
    return withCronMonitoring('cron-health-check', req, checkCronHealth);
}
