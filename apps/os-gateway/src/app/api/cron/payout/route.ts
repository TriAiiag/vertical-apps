// Async payout processing — issue #35 Option A (ai/approved), the
// architectural gate that allows ENABLE_TCS to be considered for flipping.
//
// Replaces the pre-#35 serial for-loop (GP-1..GP-5 on issue #35):
//   * OLD: plain SELECT of up to 50 PENDING rows, then per item 3 sequential
//     awaited writes with the TCS insert and turnover update BEFORE the
//     PROCESSED mark — an intra-item crash (GP-3) double-wrote
//     tcs_remittance_log and double-advanced farmers.cumulative_turnover,
//     and an abandoned tail was visible to no sweeper (GP-4).
//   * NEW: DB-as-queue mirroring the shipping claim_pending_refund pattern.
//     Each item is claimed atomically (claim_payout_for_processing RPC:
//     FOR UPDATE SKIP LOCKED, 5-min stale reclaim, retry ceiling 3) and
//     settled atomically (settle_payout_tcs RPC: TCS insert-if-absent +
//     turnover absolute set + PROCESSED mark in ONE Postgres transaction).
//     A crash between items loses nothing — the unclaimed tail is picked up
//     by the next pass; a stale PROCESSING item is re-claimable after its
//     5-minute lease expires; a partial unique index on
//     tcs_remittance_log(payout_id) is the DB-layer backstop.
//
// Domain logic (calculateTCS, PAN validation, Indian FY math) stays in
// TypeScript — single source of truth; the RPCs own only write atomicity.

import { NextResponse, NextRequest } from "next/server";
import { requireCronSecret } from "@/lib/security/route-guards";
import { withCronLock, flagReleaseUncertainResponse, alertReleaseUncertain } from "@/lib/cron/with-cron-lock";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { FEATURE_FLAGS } from "@/lib/feature-flags";
import { calculateTCS } from "@/lib/compliance/tcs-service";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { rpcWithPolicy } from "@/lib/resilience/policies";

export const dynamic = "force-dynamic";

// Drain cap per invocation — parity with the old `.limit(50)` fetch, but each
// iteration claims exactly ONE item, so the cap is a per-item checkpoint, not
// a batch grab.
const PAYOUT_CLAIM_LIMIT = 50;

// C-3 lesson from process-refunds: the cron-lock TTL must EXCEED the 5-min
// stale-reclaim window inside claim_payout_for_processing (300s). 360s > 300s.
const PAYOUT_LOCK_TTL_SECONDS = 360;

async function handlePayout(req: NextRequest): Promise<Response> {
  const unauthorized = await requireCronSecret(req);
  if (unauthorized) return unauthorized;

  const result = await withCronLock("cron:payout", PAYOUT_LOCK_TTL_SECONDS, async () => {
    if (!FEATURE_FLAGS.TCS_REMITTANCE_ENABLED) {
      console.warn("TCS feature flag disabled – awaiting legal approval. Holding payouts.");
      return apiSuccess({ status: "HELD_FOR_COMPLIANCE", reason: "TCS feature flag disabled" });
    }

    const supabase = getSupabaseServerAdmin();

    // Statutory Indian Financial Year Calculation (April 1 to March 31)
    const now = new Date();
    const currentYear = now.getFullYear();
    const startYear = now.getMonth() < 3 ? currentYear - 1 : currentYear;
    const endYearShort = (startYear + 1) % 100;
    const currentFY = `FY${startYear}-${endYearShort < 10 ? '0' + endYearShort : endYearShort}`;

    // Statutory Indian FY quarter (Q1 = Apr–Jun … Q4 = Jan–Mar) for the
    // tcs_remittance_log.financial_quarter NOT NULL column.
    const quarterMonth = (now.getMonth() - 3 + 12) % 12;
    const currentQuarter = `Q${Math.floor(quarterMonth / 3) + 1}`;

    const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
    const processed: Array<{
      payout_id: string;
      tcs_deducted: number;
      net_amount: number;
      replayed: boolean;
    }> = [];
    let replayedCount = 0;

    // ─── DB-as-queue drain loop ─────────────────────────────────────────────
    // Each iteration: claim ONE item → compute TCS → settle atomically.
    // claim returns null when the queue is drained. A crash/restart between
    // iterations cannot re-process a settled item (status gate + unique
    // index) and cannot strand the tail (PENDING items remain claimable;
    // orphaned PROCESSING items re-claimable after lease expiry).
    for (let i = 0; i < PAYOUT_CLAIM_LIMIT; i++) {
      // Atomic claim. Fail LOUD on RPC error (Round-10 F1 lesson from
      // process-refunds: a dropped RPC must never degrade to a false-green
      // "nothing to do" response).
      const { data: job, error: claimError } = await rpcWithPolicy<any>(
        "claim_payout_for_processing",
        () => supabase.rpc("claim_payout_for_processing")
      );
      if (claimError) {
        console.error("[Payout Cron] claim_payout_for_processing RPC failed:", claimError.message);
        return apiError("Payout queue claim failed: " + claimError.message, 500);
      }
      if (!job) break; // queue drained

      try {
        // Farmer's cumulative turnover for the financial year (read side of
        // the settle critical section).
        const { data: farmerData, error: farmerErr } = await supabase
          .from("farmers")
          .select("pan_number, cumulative_turnover")
          .eq("id", job.farmer_id)
          .single();

        if (farmerErr) {
          throw new Error(`Farmer fetch failed: ${farmerErr.message}`);
        }

        const cumulativeTurnover = Number(farmerData?.cumulative_turnover || 0);
        const rawPan = (farmerData?.pan_number || "").trim().toUpperCase();
        const hasPAN = Boolean(rawPan && PAN_REGEX.test(rawPan));

        // Statutory Income Tax Act Section 206C(1H) calculation
        const tcsResult = calculateTCS(
          Number(job.amount),
          cumulativeTurnover,
          hasPAN,
          currentFY
        );

        // Atomic settle: TCS insert-if-absent + turnover absolute set +
        // PROCESSED mark in one transaction. Returns { replayed, ... }.
        const { data: settle, error: settleError } = await rpcWithPolicy<any>(
          "settle_payout_tcs",
          () =>
            supabase.rpc("settle_payout_tcs", {
              p_payout_id: job.id,
              p_tcs_amount: tcsResult.tcs_amount,
              p_gross_amount: tcsResult.gross_turnover,
              p_cumulative_turnover: tcsResult.cumulative_turnover,
              p_net_amount: tcsResult.net_payout,
              p_financial_year: currentFY,
              p_financial_quarter: currentQuarter,
              p_rate_applied: tcsResult.tcs_rate,
              p_pan_provided: hasPAN,
            })
        );
        if (settleError) {
          throw new Error(`Settle failed: ${settleError.message}`);
        }

        const wasReplayed = Boolean(settle?.replayed);
        if (wasReplayed) replayedCount++;

        processed.push({
          payout_id: job.id,
          tcs_deducted: Number(settle?.tcs_deducted ?? tcsResult.tcs_amount),
          net_amount: Number(settle?.net_amount ?? tcsResult.net_payout),
          replayed: wasReplayed,
        });
      } catch (err: any) {
        // Mirror process-refunds retry semantics: increment retry_count,
        // return to PENDING for the next pass, FAILED (terminal, carries
        // error_message, no 4th attempt without manual re-drive) at 3.
        const newCount = (job.retry_count ?? 0) + 1;
        const newStatus = newCount >= 3 ? "FAILED" : "PENDING";

        await supabase
          .from("payouts")
          .update({
            status: newStatus,
            retry_count: newCount,
            error_message: err?.message ?? String(err),
            updated_at: new Date().toISOString(),
          })
          .eq("id", job.id);

        console.error(
          `[Payout Cron] payout ${job.id} failed (attempt ${newCount}/3):`,
          err?.message ?? err
        );
      }
    }

    return apiSuccess({
      status: "success",
      processed_count: processed.length,
      replayed_count: replayedCount,
      payouts: processed,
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
      console.error('[Payout] cron lock acquisition (Redis) failed:', result.error);
      return apiError('Cron lock acquisition failed (Redis unavailable)', 503);
  }
  if (result.status === 'handler-failed') {
      const err = result.error instanceof Error ? result.error : undefined;
      if (result.releaseError) {
          console.error('[Payout] lock release ALSO failed after handler failure:', result.releaseError);
      }
      console.error('[Payout] cron handler failed:', err ?? result.error);
      return apiError(`Cron handler failed: ${err?.message ?? String(result.error)}`, 500);
  }
  // completed-release-uncertain: the business work completed — return its
  // real response, flagged. No replay: the TTL is the fallback expiry.
  console.error(
      '[Payout] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
      result.releaseError
  );
  flagReleaseUncertainResponse(result.value);
  // AG review C2 on PR #159: release uncertainty on direct routes
  // must be durably alertable — stdout alone is ephemeral and Vercel
  // Cron drops response headers. Warning-level Sentry capture, same
  // semantics as the monitored wrapper (withCronMonitoring).
  await alertReleaseUncertain('cron:payout', result.releaseError);
  return result.value;
}

export async function GET(req: NextRequest) {
  return handlePayout(req);
}

export async function POST(req: NextRequest) {
  return handlePayout(req);
}
