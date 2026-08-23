import { NextRequest } from "next/server";
import { requireCronSecret } from "@/lib/security/route-guards";
import { withCronLock } from "@/lib/cron/with-cron-lock";
import { apiSuccess } from "@/lib/api-utils";
import { getSupabaseServerAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

async function handleDLQMonitor(req: NextRequest): Promise<Response> {
  const unauthorized = await requireCronSecret(req);
  if (unauthorized) return unauthorized;

  const result = await withCronLock("cron:dlq-monitor", 300, async () => {
    const supabase = getSupabaseServerAdmin();
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const { count, error } = await supabase
      .from("webhook_dead_letter")
      .select("*", { count: "exact", head: true })
      .gte("created_at", oneHourAgo);

    if (error) {
      console.error("[DLQ Monitor] Error checking DLQ count:", error);
      return apiSuccess({ status: "ERROR", error: error.message });
    }

    const recentDeadLetters = count || 0;
    if (recentDeadLetters > 0) {
      console.warn(`[DLQ Monitor] ⚠️ Alert: ${recentDeadLetters} dead letter webhook events recorded in last hour.`);
    }

    return apiSuccess({
      status: "success",
      recent_dead_letters_count: recentDeadLetters,
      alert_active: recentDeadLetters > 0
    });
  });

  if (!result) {
    return apiSuccess({ status: "LOCKED", message: "Concurrent DLQ monitor job active" });
  }

  return result;
}

export async function GET(req: NextRequest) {
  return handleDLQMonitor(req);
}

export async function POST(req: NextRequest) {
  return handleDLQMonitor(req);
}
