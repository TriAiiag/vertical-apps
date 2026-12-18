// Escrow release scanner — issue #32 D-1/D-2 (ai/approved), the producer
// side of the payout pipeline (the consumer side, the async drain queue,
// landed in PR #37).
//
// Business rules (registered in issue #32, comment 5633911851; confirmed
// by skeptic turn 5638861224):
//   * D-1 "COMPLETED + 48 hours": funds leave escrow 48h after the order
//     reaches terminal COMPLETED state, unless an active dispute holds
//     them. Anchored to COMPLETED — this repo has no DELIVERED state
//     (deliberately removed; admin status route enforces COMPLETED).
//   * D-2 "Risk-Gated Automation": below PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE
//     (default 10,000,000 paise = INR 1,00,000) to established farmers
//     (>= 3 completed paid orders) payouts enter as PENDING and drain via
//     the PR #37 queue; above threshold or new farmers they enter as
//     HELD_FOR_REVIEW and wait for an admin decision
//     (api/admin/payouts/[id]/review).
//
// Semantics (honesty clause from the decisions comment): this is a LEDGER
// transition — escrow_ledger ESCROW_HOLD -> RELEASED plus payouts row
// insertion. No money moves: C-5 remains true (zero Razorpay payout/transfer
// calls), and the ENABLE_TCS flag stays the final money gate downstream.
//
// F-1 housekeeping (issue #32 comment 5641607859): refunded orders' hold
// rows flip to REFUNDED each pass so the escrow ledger stays truthful.

import { NextResponse, NextRequest } from "next/server";
import { requireCronSecret } from "@/lib/security/route-guards";
import { withCronLock, flagReleaseUncertainResponse, alertReleaseUncertain } from "@/lib/cron/with-cron-lock";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { NotificationSender } from "@/lib/services/notification-sender";
import { rpcWithPolicy } from "@/lib/resilience/policies";

export const dynamic = "force-dynamic";

// Scan cap per invocation — parity with the payout drain cap. Each order
// releases in ONE atomic RPC, so the cap is a per-order checkpoint.
const RELEASE_SCAN_LIMIT = 50;

// C-3 lesson (lock TTL vs work): unlike the payout drain there is no
// PROCESSING lease to outlive — each release is a single atomic Postgres
// transaction and idempotency is enforced by the ESCROW_RELEASE partial
// unique index. 120s comfortably covers a 50-order pass of fast RPCs.
const RELEASE_LOCK_TTL_SECONDS = 120;

// D-2 threshold, env-tunable per the skeptic-confirmed default
// (Q-2: PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE = 1e7 paise = INR 1,00,000).
function resolveThresholdPaise(): number {
  const raw = Number(process.env.PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE);
  if (!Number.isFinite(raw) || raw <= 0) return 10_000_000;
  return Math.floor(raw);
}

async function handleReleaseEscrow(req: NextRequest): Promise<Response> {
  const unauthorized = await requireCronSecret(req);
  if (unauthorized) return unauthorized;

  const thresholdPaise = resolveThresholdPaise();

  const result = await withCronLock("cron:release-escrow", RELEASE_LOCK_TTL_SECONDS, async () => {
    const supabase = getSupabaseServerAdmin();

    // Fail LOUD on the scan RPC (Round-10 F1 lesson: a dropped queue RPC
    // must never degrade into a false-green "nothing to do" response).
    const { data: orderIds, error: scanError } = await rpcWithPolicy<string[]>(
      "find_releaseable_orders",
      () => supabase.rpc("find_releaseable_orders", { p_limit: RELEASE_SCAN_LIMIT })
    );
    if (scanError) {
      console.error("[ReleaseEscrow Cron] find_releaseable_orders RPC failed:", scanError.message);
      return apiError("Escrow scan failed: " + scanError.message, 500);
    }
    if (!orderIds || orderIds.length === 0) {
      return apiSuccess({ status: "idle", released_count: 0, scanned_count: 0 });
    }

    const released: Array<{ order_id: string; farmers: unknown; replayed: boolean }> = [];
    const replayed: Array<string> = [];
    const failed: Array<{ order_id: string; error: string }> = [];

    // Shape normalization: PostgREST renders the scan RPC's RETURNS TABLE
    // (order_id UUID) as row OBJECTS ([{order_id: '…'}]), and the pre-repo
    // sitting-era live variant returned the same object shape — while jest
    // mocks the rpc as string[], which is why this never failed in CI.
    // Live-E2E proof (2026-10-10): the object shape flowed straight into
    // p_order_id and 22P02'd every release pass. Normalize BOTH shapes to
    // plain UUID strings before the loop.
    const ids: string[] = (orderIds as unknown as Array<string | { order_id: string }>).map(
      (row) => (typeof row === "string" ? row : row.order_id)
    );

    for (const orderId of ids) {
      // One atomic transaction per order: D-1 guards rechecked under
      // FOR UPDATE, per-farmer aggregation, D-2 gate, payouts inserts,
      // ESCROW_RELEASE audit row, ESCROW_HOLD flip.
      const { data: outcome, error: releaseError } = await rpcWithPolicy<any>(
        "release_escrow_for_order",
        () =>
          supabase.rpc("release_escrow_for_order", {
            p_order_id: orderId,
            p_threshold: thresholdPaise,
          })
      );

      if (releaseError) {
        // Per-order failure is isolated (single-transaction RPC leaves
        // nothing partial) — log, report, continue the pass.
        failed.push({ order_id: orderId, error: releaseError.message });
        console.error(`[ReleaseEscrow Cron] release failed for order ${orderId}:`, releaseError.message);
        continue;
      }

      if (outcome?.released === false) {
        // Refusal with a reason (window still open, dispute appeared,
        // payment flipped away from PAID between scan and release).
        // Not an error — the order simply re-enters the scan pool.
        console.warn(
          `[ReleaseEscrow Cron] order ${orderId} refused: ${outcome?.reason ?? "unknown_reason"}`
        );
        continue;
      }

      released.push({
        order_id: orderId,
        farmers: outcome?.farmers ?? [],
        replayed: Boolean(outcome?.replayed),
      });
      if (outcome?.replayed) replayed.push(orderId);

      // M-5 (issue #51) trigger 2: escrow released → farmer push.
      // Non-fatal by design (T5 discipline: a notification outage must
      // never fail a money-committed release pass). The sender owns
      // farmer→user_id resolution AND skips the whole leg (DB included)
      // when FCM is unconfigured. outcome.farmers is
      // [{farmer_id, amount, status}] per the release_escrow_for_order
      // contract (20260912000000:184) — status passes through untouched
      // so the sender can apply the #56 status-aware wording (a
      // HELD_FOR_REVIEW payout must never read "released to your account").
      try {
        const farmerEntries: Array<{ farmer_id?: string; amount?: number; status?: string | null }> =
          Array.isArray(outcome?.farmers) ? outcome.farmers : [];
        await NotificationSender.escrowReleased({
          farmerEntries: farmerEntries
            .filter(f => f.farmer_id)
            .map(f => ({
              farmer_id: f.farmer_id as string,
              amount: f.amount ?? 0,
              status: f.status ?? null,
            })),
        });
      } catch (notifyErr) {
        console.warn(`[ReleaseEscrow Cron] farmer push failed for order ${orderId} (non-fatal):`, notifyErr);
      }
    }

    // F-1 housekeeping: refunded orders' hold rows -> REFUNDED.
    let holdsMarkedRefunded = 0;
    const { data: flipped, error: housekeepingError } = await rpcWithPolicy<number | null>(
      "mark_holds_of_refunded_orders",
      () => supabase.rpc("mark_holds_of_refunded_orders")
    );
    if (housekeepingError) {
      // Housekeeping is truth repair, not money movement — report loudly
      // but do not fail the pass that already committed releases.
      console.error(
        "[ReleaseEscrow Cron] mark_holds_of_refunded_orders RPC failed:",
        housekeepingError.message
      );
    } else {
      holdsMarkedRefunded = Number(flipped ?? 0);
    }

    return apiSuccess({
      status: failed.length > 0 ? "partial" : "success",
      scanned_count: orderIds.length,
      released_count: released.length,
      replayed_count: replayed.length,
      threshold_paise: thresholdPaise,
      released,
      failed,
      holds_marked_refunded: holdsMarkedRefunded,
    });
  });

  // WO-CRON-TRUTH-001 (#158): every lock outcome is explicit now — a bare
  // null no longer exists (see CronLockOutcome in with-cron-lock.ts).
  if (result.status === 'completed') {
      return result.value;
  }
  if (result.status === 'skipped-lock-busy') {
      // HTTP 200 for scheduler compatibility; the body states the skip —
      // NOT a business success (AG review G-1 on PR #159: WO §3 requires a
      // lock-busy skip to be NON-success so external callers inspecting
      // body.success do not record a completed run for work that never ran).
      return NextResponse.json(
          {
              success: false,
              skipped: true,
              status: 'LOCKED',
              message: 'Concurrent job is active — this invocation performed no business work',
          },
          { status: 200 }
      );
  }
  if (result.status === 'acquire-failed') {
      console.error('[ReleaseEscrow] cron lock acquisition (Redis) failed:', result.error);
      return apiError('Cron lock acquisition failed (Redis unavailable)', 503);
  }
  if (result.status === 'handler-failed') {
      const err = result.error instanceof Error ? result.error : undefined;
      if (result.releaseError) {
          console.error('[ReleaseEscrow] lock release ALSO failed after handler failure:', result.releaseError);
      }
      console.error('[ReleaseEscrow] cron handler failed:', err ?? result.error);
      return apiError(`Cron handler failed: ${err?.message ?? String(result.error)}`, 500);
  }
  // completed-release-uncertain: the business work completed — return its
  // real response, flagged. No replay: the TTL is the fallback expiry.
  console.error(
      '[ReleaseEscrow] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
      result.releaseError
  );
  flagReleaseUncertainResponse(result.value);
  // AG review C2 on PR #159: release uncertainty on direct routes
  // must be durably alertable — stdout alone is ephemeral and Vercel
  // Cron drops response headers. Warning-level Sentry capture, same
  // semantics as the monitored wrapper (withCronMonitoring).
  await alertReleaseUncertain('cron:release-escrow', result.releaseError);
  return result.value;
}

export async function GET(req: NextRequest) {
  return handleReleaseEscrow(req);
}

export async function POST(req: NextRequest) {
  return handleReleaseEscrow(req);
}
