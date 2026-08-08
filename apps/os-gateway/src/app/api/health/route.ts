import { NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";

export const dynamic = 'force-dynamic';

const version = "2.1.1";

const requiredEnv = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ADMIN_SESSION_SECRET",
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
      console.error("[route] Error:", err);
    return { ok: false, error: err?.message || 'Unknown DB error' };
  }
}

export async function GET() {
  const start = Date.now();

  const missingEnv = requiredEnv.filter((key) => !process.env[key]);
  const envCheck: HealthCheck = {
    ok: missingEnv.length === 0,
    error: missingEnv.length > 0
      ? `Missing: ${missingEnv.join(', ')}`
      : undefined,
  };

  const dbCheck = await checkDatabase();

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
        "Cache-Control": "no-store, max-age=0, must-revalidate",
      },
    }
  );
}
