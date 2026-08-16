import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { requireCronSecret } from "@/lib/security/route-guards";

// S4-D: Cron job for escalating stale tickets
// Triggered periodically by Vercel Cron or scheduled runners.

export const dynamic = "force-dynamic";

async function handleEscalation(req: NextRequest) {
  const guard = await requireCronSecret(req);
  if (guard) return guard;

  try {
    const supabase = getSupabaseServerAdmin();

    // Call the Postgres RPC function to escalate stale tickets
    const { error } = await supabase.rpc("escalate_stale_tickets");

    if (error) {
      throw error;
    }

    return apiSuccess({ message: "Ticket escalation executed successfully." });
  } catch (err: unknown) {
    console.error("[escalate-tickets] Error:", err);
    return apiError("Internal server error during ticket escalation.", 500);
  }
}

export async function GET(req: NextRequest) {
  return handleEscalation(req);
}

export async function POST(req: NextRequest) {
  return handleEscalation(req);
}
