import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { apiSuccess, apiError } from "@/lib/api-utils";

// S4-D: Cron job for escalating stale tickets
// This route should be triggered periodically by Vercel Cron or another scheduler.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    // Basic verification that this is an internal cron request.
    // In production, you would check `req.headers.get('Authorization') === process.env.CRON_SECRET`
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = req.headers.get('authorization');
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return apiError("Unauthorized cron request", 401);
    }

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
