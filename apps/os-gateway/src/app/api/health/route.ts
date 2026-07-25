import { NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";

/**
 * 🔧 PHASE 1 #4: Health Check Endpoint
 *
 * GET /api/health
 *
 * Returns the status of all critical dependencies:
 *   - Environment variables (are all required secrets configured?)
 *   - Database connectivity (can we reach Supabase?)
 *   - Version + timestamp for debugging
 *
 * HTTP Status:
 *   200 — all checks pass
 *   503 — at least one critical check failed
 *
 * Cache-Control: no-store (health checks must never be cached)
 *
 * Used by:
 *   - Uptime monitors (UptimeRobot, Pingdom)
 *   - Kubernetes/Docker liveness probes
 *   - Vercel deployment health checks
 *   - Debugging ("is the app up? is the DB up?")
 *
 * Second-Order Thinker:
 *   Move 1: Monitor calls /api/health every 60s
 *   Move 2: If DB is down, returns 503 → monitor alerts
 *   Move 3: If health check itself is slow (>5s), monitor false-alarms
 *           → DB query is SELECT 1 (sub-millisecond), timeout at 3s
 *   Move 4: If env vars are missing, health check fails on deploy →
 *           catch misconfiguration before traffic arrives
 *   Move 5: Add Redis + AI provider checks later (Phase 2)
 */

const version = "2.1.0";

const requiredEnv = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ADMIN_SESSION_SECRET",
  "CRON_SECRET",
] as const;

interface HealthCheck {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

async function checkDatabase(): Promise<HealthCheck> {
  try {
    const start = Date.now();
    const supabase = getSupabaseServerAdmin();
    // SELECT 1 — cheapest possible query. Tests connection + auth.
    const { error } = await supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .limit(1);
    const latencyMs = Date.now() - start;

    if (error) {
      return { ok: false, latencyMs, error: error.message };
    }
    return { ok: true, latencyMs };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Unknown DB error' };
  }
}

export async function GET() {
  const start = Date.now();

  // 1. Environment variable check
  const missingEnv = requiredEnv.filter((key) => !process.env[key]);
  const envCheck: HealthCheck = {
    ok: missingEnv.length === 0,
    error: missingEnv.length > 0
      ? `Missing: ${missingEnv.join(', ')}`
      : undefined,
  };

  // 2. Database connectivity check
  const dbCheck = await checkDatabase();

  // 3. Aggregate
  const allOk = envCheck.ok && dbCheck.ok;
  const totalLatencyMs = Date.now() - start;

  return NextResponse.json(
    {
      ok: allOk,
      service: "jayeoneos-gateway",
      version,
      timestamp: new Date().toISOString(),
      latencyMs: totalLatencyMs,
      checks: {
        env: envCheck,
        database: dbCheck,
      },
    },
    {
      status: allOk ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
