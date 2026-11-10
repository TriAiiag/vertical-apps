// A1 (issue #55, approved Design A′ — skeptic Turn 3 ACCEPT, 2026-09-15) —
// daily WhatsApp escrow-release digest for farmers.
//
// AUTH: `withCronMonitoring` enforces `requireCronSecret` before any
// handler logic runs (cron-monitoring.ts:64-66) — same guard chain as
// every withCronMonitoring-wrapped cron route (dlq-monitor, health-check).
// The 401-without-bearer behavior is pinned by the route test suite.
//
// Design contract (the debate's load-bearing decisions, all verified):
//   * One message per farmer per day — message count bounded by farmer
//     count, never by order count (the wallet-drain objection, answered).
//   * Claim-first: claim_payout_digest_batch atomically selects + claims
//     per farmer BEFORE any send. A crash between send and mark leaves
//     sent_at NULL, which covers NOTHING in the anti-join — the payouts
//     wait for the next run (at-least-once, delay-not-loss). No DELETE
//     anywhere (forward-only discipline).
//   * Selection is WINDOW-FREE by design: status IN (PENDING, PROCESSED)
//     + anti-join on covered_payout_ids + cold-start cutoff. NEVER add a
//     `created_at >= digest_date` predicate — a date window permanently
//     skips payouts that land across a boundary (Round 2 §3-d analysis).
//   * Totals aggregate COALESCE(net_amount, amount): PENDING rows carry
//     NULL net until settle_payout_tcs runs — gross is the honest figure
//     pre-settlement, and the message says "processing continues", never
//     "paid" (truthfulness discipline, T4).
//   * Dormant-by-design until the owner sets the two WhatsApp env vars on
//     the #53 checklist (isFcmConfigured precedent): dormant runs claim
//     nothing, burn no attempts, and tombstone no rows.
//   * The message rides the WhatsApp TEMPLATE path (R-1: free-form text
//     does not deliver outside Meta's 24h customer-service window) — the
//     escrow_release_digest template approval is the owner-side item
//     already on #53. FCM push for escrow release is status-aware (#56);
//     this digest never duplicates a same-day per-release push 1:1 — it
//     is the daily aggregation layer on the bedrock channel.
//
// Scheduling: daily 13:00 UTC lane in cron-scheduler.yml (18:30 IST —
// money-arrival news at a human hour). A capped or partial pass is a
// checkpoint: uncovered farmers are first in line tomorrow (selection
// orders by oldest uncovered payout).

import { NextRequest } from "next/server";
import { withCronMonitoring } from "@/lib/cron-monitoring";
import { withCronLock } from "@/lib/cron/with-cron-lock";
// flagReleaseUncertainResponse is not called directly here: withCronMonitoring
// stamps X-Cron-Lock-Release: uncertain on the response for
// completed_release_uncertain outcomes (AG review G-4 on PR #159), alongside
// the CronResult body + cron_runs telemetry below.
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { NotificationSender } from "@/lib/services/notification-sender";
import { rpcWithPolicy } from "@/lib/resilience/policies";

export const dynamic = "force-dynamic";

// C-4 day-one guard: payouts created before this UTC instant are never
// digested — backfilling the whole payout history into day-one digests is
// the blast the debate rejected. Forward-only: adjust only FORWARD if the
// lane activates later than planned. No repo precedent existed for a date
// constant; this is the boring, test-pinnable shape (Round 2 §3-e).
const DIGEST_COLD_START_UTC = "2026-09-16T00:00:00Z";

// Per-run batch cap (RELEASE_SCAN_LIMIT / PAYOUT_CLAIM_LIMIT precedent).
// ~0.6–1.2s per farmer (WhatsApp RTT + mark RPC) × 100 ≈ 120s worst case.
const DIGEST_BATCH_CAP = 100;

// Lock TTL must exceed the worst-case capped loop (~120s above); 300s
// matches the slow-lane TTLs with headroom. withCronLock has no watchdog
// by design — if the TTL expires mid-run and a second runner enters, the
// claim RPC's LEASE-GATED takeover is the correctness backstop, not the
// lock (#61 hotfix: a claim younger than 1800s is takeover-proof — see
// 20260915000002_payout_digest_claim_lease.sql. The PRE-hotfix comment
// here claimed the bare sent_at-NULL takeover predicate was the
// backstop; that predicate was the hole, not the backstop — a concurrent
// runner took over rows the origin was still sending).
const DIGEST_LOCK_TTL_SECONDS = 300;

/** WhatsApp bedrock config gate (issue #53 gate-0; isFcmConfigured precedent). */
function isWhatsAppConfigured(): boolean {
    return Boolean(process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

interface DigestBatchEntry {
    farmer_id: string;
    phone: string;
    total_net_paise: number | string;
    order_count: number | string;
    covered_payout_ids: string[];
}

async function handlePayoutDigest(req: NextRequest): Promise<Response> {
    return withCronMonitoring("payout-digest", req, async () => {
        const result = await withCronLock("cron:payout-digest", DIGEST_LOCK_TTL_SECONDS, async () => {
            // Dormant gate — BEFORE any claim: unconfigured WhatsApp must
            // burn no attempts and tombstone no farmer-days. Activation is
            // the owner setting the two env vars already on the #53
            // checklist; the next 13:00 UTC lane then goes live by itself.
            if (!isWhatsAppConfigured()) {
                return {
                    success: true,
                    status: "dormant",
                    digest_date: new Date().toISOString().slice(0, 10),
                    claimed_count: 0,
                    sent_count: 0,
                    message: "WhatsApp env vars unset (#53 gate-0) — digest dormant by design",
                };
            }

            const supabase = getSupabaseServerAdmin();
            // UTC date of the run. The 13:00 UTC lane makes the normal case
            // stable; an off-lane manual re-run simply lands on that UTC
            // date's row — the anti-join keeps coverage correct across any
            // boundary (no window arithmetic to get wrong).
            const digestDate = new Date().toISOString().slice(0, 10);

            // 1. Claim batch — atomic per-farmer select + claim, server-side.
            //    Fail LOUD (Round-10 F1 lesson): a dropped claim RPC must
            //    never degrade into a false-green "nothing to do".
            const { data: batch, error: claimError } = await rpcWithPolicy<DigestBatchEntry[]>(
                "claim_payout_digest_batch",
                () =>
                    supabase.rpc("claim_payout_digest_batch", {
                        p_digest_date: digestDate,
                        p_cold_start_cutoff: DIGEST_COLD_START_UTC,
                        p_limit: DIGEST_BATCH_CAP,
                    })
            );
            if (claimError) {
                throw new Error(`digest claim RPC failed: ${claimError.message}`);
            }
            if (!batch || batch.length === 0) {
                return {
                    success: true,
                    status: "idle",
                    digest_date: digestDate,
                    claimed_count: 0,
                    sent_count: 0,
                };
            }

            // 2. Per-farmer send loop — one farmer's failure never stops the
            //    pass (the per-order isolation discipline of release-escrow).
            const failed: Array<{ farmer_id: string; error: string }> = [];
            let sentCount = 0;

            for (const entry of batch) {
                try {
                    const sent = await NotificationSender.sendEscrowReleaseDigest({
                        farmerPhone: entry.phone,
                        totalNetPaise: Number(entry.total_net_paise),
                        orderCount: Number(entry.order_count),
                    });

                    if (!sent) {
                        // Send refused (API error / bad number). The claim
                        // row stays unsent — covered_payout_ids covers
                        // nothing, attempts already consumed by the claim.
                        // Same-day manual re-runs can take over (attempts
                        // < 3); tomorrow's lane always can.
                        failed.push({ farmer_id: entry.farmer_id, error: "whatsapp_send_refused" });
                        continue;
                    }

                    // 3. Mark sent — idempotent, only-if-unsent. Totals and
                    //    covered ids stay frozen at claim time (the row
                    //    describes exactly what the message described).
                    const { data: marked, error: markError } = await rpcWithPolicy<boolean>(
                        "mark_payout_digest_sent",
                        () =>
                            supabase.rpc("mark_payout_digest_sent", {
                                p_farmer_id: entry.farmer_id,
                                p_digest_date: digestDate,
                            })
                    );
                    if (markError) {
                        failed.push({ farmer_id: entry.farmer_id, error: markError.message });
                        continue;
                    }
                    if (marked === false) {
                        // Already marked by a concurrent runner (lock-TTL
                        // overrun + takeover): this send was the accepted
                        // rare duplicate (at-least-once). The farmer-day is
                        // complete either way — count it, log the overlap.
                        console.warn(
                            `[PayoutDigest] duplicate-send overlap for farmer ${entry.farmer_id} — row already marked`
                        );
                    }
                    sentCount += 1;
                } catch (sendErr: unknown) {
                    const msg = sendErr instanceof Error ? sendErr.message : String(sendErr);
                    failed.push({ farmer_id: entry.farmer_id, error: msg });
                }
            }

            return {
                success: failed.length === 0,
                status: failed.length > 0 ? "partial" : "success",
                digest_date: digestDate,
                claimed_count: batch.length,
                sent_count: sentCount,
                failed,
            };
        });

        // WO-CRON-TRUTH-001 (#158): every lock outcome is explicit now — a
        // bare null no longer exists (see CronLockOutcome in
        // with-cron-lock.ts). Mapping per issue #158 §3: skip → 207 + partial
        // row; acquire/handler failures → thrown → 'failed' row + Sentry;
        // release-uncertain → 200 (work done, no replay) + partial row.
        if (result.status === 'completed') {
            return result.value;
        }
        if (result.status === 'skipped-lock-busy') {
            // success:false → withCronMonitoring persists 'partial' (NOT
            // 'success') + metadata.outcome + HTTP 207. The body states the
            // skip explicitly.
            return {
                success: false,
                skipped: true,
                status: 'skipped_lock_busy',
                outcome: 'skipped_lock_busy',
                digest_date: new Date().toISOString().slice(0, 10),
                message: 'Concurrent job is active — this invocation performed no business work',
            };
        }
        if (result.status === 'acquire-failed') {
            console.error('[PayoutDigest] cron lock acquisition (Redis) failed:', result.error);
            // Throw → withCronMonitoring records 'failed' + Sentry + HTTP 500.
            throw new Error(
                `Cron lock acquisition failed (Redis): ${result.error instanceof Error ? result.error.message : String(result.error)}`
            );
        }
        if (result.status === 'handler-failed') {
            if (result.releaseError) {
                console.error('[PayoutDigest] lock release ALSO failed after handler failure:', result.releaseError);
            }
            // Rethrow the ORIGINAL error — failure monitoring must see the
            // handler's own failure, never a Redis relabel.
            throw result.error;
        }
        // completed-release-uncertain: the business work completed. Return
        // its result (the handler's own success flag is carried through —
        // a resolved handler that internally flagged partial failure keeps
        // that truthfulness), with the release warning in body + telemetry.
        console.error(
            '[PayoutDigest] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
            result.releaseError
        );
        const handlerValue = result.value as Record<string, unknown>;
        return {
            ...handlerValue,
            success: (handlerValue.success ?? true) as boolean,
            handler_status: handlerValue?.status,
            status: 'completed_release_uncertain',
            outcome: 'completed_release_uncertain',
            warning: 'handler completed; Redis lock release failed — TTL fallback active (no replay)',
        };

    });
}

export async function GET(req: NextRequest) {
    return handlePayoutDigest(req);
}

export async function POST(req: NextRequest) {
    return handlePayoutDigest(req);
}
