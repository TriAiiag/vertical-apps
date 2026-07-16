import { NextResponse } from "next/server";

const version = "2.0.0";

const requiredEnv = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ADMIN_SESSION_SECRET",
  "CRON_SECRET",
  "SMS_GATEWAY_SECRET",
] as const;

export function GET() {
  const missingCount = requiredEnv.filter((key) => !process.env[key]).length;

  return NextResponse.json(
    {
      ok: missingCount === 0,
      service: "jayeoneos-gateway",
      version,
      timestamp: new Date().toISOString(),
      checks: {
        env: {
          ok: missingCount === 0,
          missingCount,
        },
      },
    },
    {
      status: missingCount === 0 ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
