// 🔐 SECURITY FIX (C-3, AUDIT-CORRECTED): Cron lock TTL raised 120s → 360s.
//   The stale-reclaim window in `claim_pending_refund` is 300s (any
//   PROCESSING job older than 5 min is re-claimable). With the old 120s TTL
//   the lock expired while a slow run was still in flight, so any tick after
//   the job went stale (t+300s) could re-claim it → double refund. 360s > 300s
//   covers runs up to 360s; note this raises the threshold, it does not
//   eliminate the race for runs longer than 360s — the structural guards are
//   the notes-based dedupe below plus the C-4 partial unique index and the
//   atomic claim RPC at the DB layer.
//
// 🔐 SECURITY FIX (C-3, AUDIT-CORRECTED): Idempotency at the Razorpay layer.
//   The original Phase-5 fix passed `X-Razorpay-Idempotency-Key` as a third
//   argument to `razorpay.payments.refund()`. That is DEAD CODE — and worse —
//   on razorpay-node@2.9.6 (the pinned version):
//     1. `refund(paymentId, params, callback)` — the 3rd parameter is a
//        CALLBACK. Passing `{ headers }` makes nodeify invoke it as a function
//        inside `.then()` → TypeError → EVERY refund call rejects at runtime.
//        (tsc catches this too: TS2353 'headers' does not exist in type
//        '(err, data) => void'.)
//     2. Even instance-level headers cannot deliver the key: the SDK's
//        api.js filters ALL custom headers through an allowlist that contains
//        only `X-Razorpay-Account` and `Content-Type`.
//   So the HTTP-header route is structurally impossible on this SDK version.
//   The working idempotency contract implemented here is notes-based:
//     - every refund this cron creates carries `notes.idempotency_key`
//       (= refund_<order_id>_<capturedPaymentId>);
//     - before creating a refund we fetch the payment's existing refunds and
//       replay (mark COMPLETED) if one already carries the same key. Refunds
//       created by the pre-fix code already carry this note, so the check
//       covers them retroactively.
//   Backstops: Razorpay rejects a second FULL refund that exceeds the
//   refundable amount, and the C-4 unique index + atomic claim prevent two
//   in-flight claims of the same job.

import { NextResponse, NextRequest } from 'next/server';
import { requireCronSecret } from '@/lib/security/route-guards';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { apiSuccess, apiError } from '@/lib/api-utils';
import Razorpay from 'razorpay';
import { withCronLock, flagReleaseUncertainResponse, alertReleaseUncertain } from '@/lib/cron/with-cron-lock';
import { fireWithPolicy, rpcWithPolicy, razorpayPolicy } from '@/lib/resilience/policies';
import { sendTrackedWhatsApp } from '@/lib/os/whatsapp';


/**
 * WO-D Gap D/E (r228, issue #103): derive the post-refund payment_status.
 * A refund of less than the order total is a PARTIAL refund — stamping it
 * REFUNDED lied about the money state (full refund recorded for a partial
 * one) and left no legal home for the remainder. PARTIALLY_REFUNDED is
 * terminal under the one-refund-per-order contract (uniq_order_refund).
 */
function postRefundStatus(refundAmountPaise: number, orderTotalPaise: number): 'REFUNDED' | 'PARTIALLY_REFUNDED' {
    return refundAmountPaise < orderTotalPaise ? 'PARTIALLY_REFUNDED' : 'REFUNDED';
}
export const dynamic = 'force-dynamic';

async function notifyRefundCompleted(supabase: any, orderId: string, amountPaise: number, rzpRefundId: string) {
    try {
        const { data: orderRow, error } = await supabase
            .from('orders')
            .select('customer_phone, total_amount')
            .eq('id', orderId)
            .single();

        if (error || !orderRow || !orderRow.customer_phone) {
            // NULL-phone edge handled safely
            return;
        }

        const shortId = orderId.slice(-6).toUpperCase();
        const refundCompletedMsg = `✅ మీ ఆర్డర్ #${shortId} రీఫండ్ విజయవంతంగా పూర్తయింది. (Refund of ₹${((orderRow.total_amount || amountPaise) / 100).toFixed(2)} completed for Order #${shortId}.)\n` +
            `సహాయం కోసం మమ్మల్ని సంప్రదించండి: hello@triaiiag.com`;

        await sendTrackedWhatsApp({
            orderId,
            to: orderRow.customer_phone,
            text: refundCompletedMsg,
            status: 'REFUND_COMPLETED',
            shortId,
        });
    } catch (err) {
        console.warn('[RefundCron] notifyRefundCompleted non-fatal error:', err);
    }
}

export async function GET(req: NextRequest) {
    const guard = await requireCronSecret(req);
    if (guard) return guard;

    // C-3: TTL 360s (> 300s stale-reclaim window). See file header.
    const result = await withCronLock('process-refunds', 360, async () => {
        const supabase = getSupabaseServerAdmin();

        // Atomic claim: picks PENDING jobs OR recovers PROCESSING jobs stuck >5min
        // 🔐 Round 10 (F1): fail loud. A missing/dropped RPC previously degraded
        // to a silent null and a false-green "No pending refunds" response while
        // every real refund stayed PENDING forever.
        const { data: job, error: claimError } = await rpcWithPolicy<any>('claim_pending_refund', () =>
            supabase.rpc('claim_pending_refund')
        );
        if (claimError) {
            console.error('[process-refunds] claim_pending_refund RPC failed:', claimError.message);
            return apiError('Refund queue claim failed: ' + claimError.message, 500);
        }

        if (!job) return apiSuccess({ message: 'No pending refunds' });

        try {
            if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
                throw new Error("Razorpay credentials missing");
            }

            const razorpay = new Razorpay({
                key_id: process.env.RAZORPAY_KEY_ID,
                key_secret: process.env.RAZORPAY_KEY_SECRET,
            });

            let capturedPaymentId = job.metadata?.razorpay_refund_id;

            if (!capturedPaymentId && job.metadata?.razorpay_order_id) {
                const payments = await fireWithPolicy(razorpayPolicy, () =>
                    razorpay.orders.fetchPayments(job.metadata.razorpay_order_id)
                );
                const capturedPayment = payments.items.find((p: any) => p.status === 'captured');
                if (capturedPayment) {
                    capturedPaymentId = capturedPayment.id;
                }
            }

            if (!capturedPaymentId) {
                throw new Error("No captured payment found for this order");
            }

            // C-3: stable per (order_id, capturedPaymentId).
            const idempotencyKey = `refund_${job.order_id}_${capturedPaymentId}`;

            // ─── C-3 (AUDIT-CORRECTED): notes-based dedupe pre-check ───
            // If a refund with this key already exists (created by a prior run,
            // including pre-fix runs that already wrote the note), replay it
            // instead of creating a second refund.
            try {
                const existing: any = await fireWithPolicy(razorpayPolicy, () =>
                    razorpay.payments.fetchMultipleRefund(
                        capturedPaymentId,
                        { count: 100 }
                    )
                );
                const already = (existing?.items || []).find(
                    (r: any) => r?.notes?.idempotency_key === idempotencyKey
                );
                if (already) {
                    await supabase.from('escrow_ledger')
                        .update({
                            status: 'COMPLETED',
                            processed_at: new Date().toISOString(),
                            metadata: { ...job.metadata, razorpay_refund_id: already.id }
                        })
                        .eq('id', job.id);
                    // WO-D r228: replay path derives partial vs full the same way.
                    const { data: replayOrder } = await supabase.from('orders')
                        .select('total_amount').eq('id', job.order_id).single();
                    await supabase.from('orders')
                        .update({ payment_status: postRefundStatus(job.amount, replayOrder?.total_amount ?? job.amount) })
                        .eq('id', job.order_id);
                    await notifyRefundCompleted(supabase, job.order_id, job.amount, already.id);
                    console.warn('[RefundCron] Idempotent replay — refund already exists:', already.id);
                    return apiSuccess({ ran_at: new Date().toISOString(), replayed: true });
                }
            } catch (checkErr: any) {
                // Dedupe check is best-effort: if the listing call fails, proceed —
                // the C-4 unique index and the claim RPC remain the backstops.
                console.warn('[RefundCron] Refund-list dedupe check failed (proceeding):', checkErr?.message);
            }

            // C-3 (AUDIT-CORRECTED): 2-arg SDK form — razorpay-node@2.9.6 has no
            // per-request header support; the idempotency key lives in `notes`.
            // Unit fix (issue #32 decisions comment §D): escrow_ledger.amount
            // is ALREADY paise — both writers store paise (cancel route:
            // order.total_amount; admin refund: refundAmount bounded by
            // order.total_amount). The x100 was a rupee->paise
            // double-conversion that attempted every refund at 100x the
            // captured amount -> guaranteed Razorpay rejection -> silent
            // FAILED-at-3 for every real refund.
            const rzpRefund = await fireWithPolicy(razorpayPolicy, () =>
                razorpay.payments.refund(
                    capturedPaymentId,
                    {
                        amount: job.amount, // paise (escrow_ledger.amount contract)
                        notes: { idempotency_key: idempotencyKey }
                    }
                )
            );

            await supabase.from('escrow_ledger')
                .update({
                    status: 'COMPLETED',
                    processed_at: new Date().toISOString(),
                    metadata: { ...job.metadata, razorpay_refund_id: rzpRefund.id }
                })
                .eq('id', job.id);

            // WO-D r228: partial refund → PARTIALLY_REFUNDED (terminal);
            // full refund → REFUNDED. Never lie about the money state.
            const { data: orderRow } = await supabase.from('orders')
                .select('total_amount').eq('id', job.order_id).single();
            await supabase.from('orders')
                .update({ payment_status: postRefundStatus(job.amount, orderRow?.total_amount ?? job.amount) })
                .eq('id', job.order_id);
            await notifyRefundCompleted(supabase, job.order_id, job.amount, rzpRefund.id);

        } catch (err: any) {
            console.error("[route] Error:", err);
            const newCount = (job.retry_count ?? 0) + 1;
            const newStatus = newCount >= 3 ? 'FAILED' : 'PENDING';

            await supabase.from('escrow_ledger')
                .update({
                    status: newStatus,
                    retry_count: newCount,
                    error_log: err.message
                })
                .eq('id', job.id);

            console.error('[RefundCron] Failed:', err.message);
        }

        return apiSuccess({ ran_at: new Date().toISOString() });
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
        console.error('[RefundCron] cron lock acquisition (Redis) failed:', result.error);
        return apiError('Cron lock acquisition failed (Redis unavailable)', 503);
    }
    if (result.status === 'handler-failed') {
        const err = result.error instanceof Error ? result.error : undefined;
        if (result.releaseError) {
            console.error('[RefundCron] lock release ALSO failed after handler failure:', result.releaseError);
        }
        console.error('[RefundCron] cron handler failed:', err ?? result.error);
        return apiError(`Cron handler failed: ${err?.message ?? String(result.error)}`, 500);
    }
    // completed-release-uncertain: the business work completed — return its
    // real response, flagged. No replay: the TTL is the fallback expiry.
    console.error(
        '[RefundCron] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
        result.releaseError
    );
    flagReleaseUncertainResponse(result.value);
    // AG review C2 on PR #159: release uncertainty on direct routes
    // must be durably alertable — stdout alone is ephemeral and Vercel
    // Cron drops response headers. Warning-level Sentry capture, same
    // semantics as the monitored wrapper (withCronMonitoring).
    await alertReleaseUncertain('process-refunds', result.releaseError);
    return result.value;
}
