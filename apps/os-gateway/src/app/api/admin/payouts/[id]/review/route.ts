// Admin payout review — issue #32 D-2 "Risk-Gated Automation" human gate
// (ai/approved). Payouts that entered as HELD_FOR_REVIEW (above the
// PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE boundary, or to farmers with fewer
// than 3 completed paid orders) wait here for an admin decision:
//
//   POST { action: "approve" }  HELD_FOR_REVIEW -> PENDING
//        (the PR #37 drain queue picks it up on its next pass)
//   POST { action: "reject" }   HELD_FOR_REVIEW -> FAILED
//        (terminal; error_message carries the human decision for the audit
//        trail — a future re-drive would be a NEW payout row)
//
// Transition-guarded like api/admin/orders/[id]/refund: the UPDATE is
// conditioned on status = 'HELD_FOR_REVIEW', so a concurrent change (or a
// double-click) yields 409, never a double transition. Any other status is
// a 409 with the current status named — the admin dashboard can render it.

import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

const SESSION_COOKIE = "jayeone_admin_session";

const REVIEW_ACTIONS = new Set(["approve", "reject"]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: payoutId } = await params;

  const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
  if (!(await verifyAdminSession(sessionCookie))) {
    return apiError("Unauthorized", 401);
  }

  // UUID shape guard before it ever reaches the database layer.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payoutId)) {
    return apiError("Invalid payout id", 400);
  }

  let action: string;
  let note: string | undefined;
  try {
    const body = await req.json();
    action = String(body?.action ?? "");
    note = typeof body?.note === "string" ? body.note.slice(0, 500) : undefined;
  } catch {
    return apiError("Invalid JSON body", 400);
  }

  if (!REVIEW_ACTIONS.has(action)) {
    return apiError("action must be 'approve' or 'reject'", 400);
  }

  try {
    const supabaseAdmin = getSupabaseServerAdmin();

    // Read the row first so non-HELD states get a named 409 (not a silent
    // no-op) — the refund-route transition-guard pattern.
    const { data: payout, error: fetchError } = await supabaseAdmin
      .from("payouts")
      .select("id, farmer_id, order_id, amount, status")
      .eq("id", payoutId)
      .single();

    if (fetchError || !payout) {
      return apiError("Payout not found", 404);
    }

    if (payout.status !== "HELD_FOR_REVIEW") {
      return apiError(`Payout is not HELD_FOR_REVIEW (current: ${payout.status})`, 409);
    }

    // Transition-guarded update: only a row still HELD_FOR_REVIEW moves.
    const { data: updated, error: updateError } = await supabaseAdmin
      .from("payouts")
      .update({
        status: action === "approve" ? "PENDING" : "FAILED",
        error_message:
          action === "approve"
            ? null
            : note
              ? `Rejected by admin review: ${note}`
              : "Rejected by admin review",
        updated_at: new Date().toISOString(),
      })
      .eq("id", payoutId)
      .eq("status", "HELD_FOR_REVIEW")
      .select("id, status");

    if (updateError) {
      console.error("[PayoutReview] update failed:", updateError.message);
      return apiError("Review update failed: " + updateError.message, 500);
    }
    if (!updated || updated.length === 0) {
      // Concurrent transition between the read and the write.
      return apiError("Payout status changed concurrently. Please re-check.", 409);
    }

    console.warn(
      `[PayoutReview] payout ${payoutId} ${action === "approve" ? "approved" : "rejected"}` +
        (note ? ` (note: ${note})` : "")
    );

    return apiSuccess({
      payout_id: payoutId,
      action,
      new_status: updated[0].status,
    });
  } catch (err: any) {
    console.error("[PayoutReview] Error:", err);
    return apiError("Internal Server Error", 500);
  }
}
