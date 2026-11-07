import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import crypto from "crypto";
import * as Sentry from "@sentry/nextjs";
import { rpcWithPolicy } from "@/lib/resilience/policies";


/**
 * Jayeone OS: Razorpay Webhook Handler
 * This endpoint receives server-to-server notifications from Razorpay
 * about payment status changes (captured, failed, etc.)
 */
/**
 * W1 r164-D11 (R-2): replay freshness bound. Razorpay redelivers for up to
 * ~24h; an event older than 48h delivered with a VALID signature is either
 * a very stale queue, a misconfigured replay tool, or an attacker holding a
 * captured payload. Freshness was previously only as durable as the
 * webhook_events claim row — now it is bounded by wall-clock time
 * independently of any database state.
 */
const WEBHOOK_MAX_EVENT_AGE_MS = 48 * 60 * 60 * 1000;

/**
 * W1 r164-D11 (R-3): dual-secret rotation support. During a secret rotation
 * window, events signed with the previous secret must still verify (Razorpay
 * retries in-flight events with the old secret until their queue drains).
 * Verification order: current secret first, then `_PREVIOUS` if configured.
 * Both comparisons are constant-time.
 */
function verifyWebhookSignature(body: string, signature: string): { valid: boolean; usedSecret: "current" | "previous" | null } {
    const candidates: Array<{ secret: string | undefined; label: "current" | "previous" }> = [
        { secret: process.env.RAZORPAY_WEBHOOK_SECRET, label: "current" },
        { secret: process.env.RAZORPAY_WEBHOOK_SECRET_PREVIOUS, label: "previous" },
    ];
    for (const { secret, label } of candidates) {
        if (!secret) continue;
        const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");
        const sigBuf = Buffer.from(signature, "hex");
        const expectedBuf = Buffer.from(expected, "hex");
        if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
            return { valid: true, usedSecret: label === "current" ? "current" : "previous" };
        }
    }
    return { valid: false, usedSecret: null };
}
/**
 * Ensures the ESCROW_HOLD row is written for the given order if it is missing.
 * Used by the early-exit path when an order is already PAID (e.g. by payment-verify)
 * to prevent the audit trail from being silently dropped due to race conditions.
 */
async function ensureEscrowHold(supabase: any, razorpayOrderId: string, isRepair: boolean = false) {
    const { data: orderDetails } = await supabase
        .from("orders")
        .select(`
            id,
            payment_status,
            status,
            farmer_tip,
            order_items (
                quantity,
                price_locked,
                product_id,
                products (
                    farmer_id
                )
            )
        `)
        .eq("razorpay_order_id", razorpayOrderId)
        .single();

    if (orderDetails) {
        // S1 state gate (#89): an ESCROW_HOLD may only exist for a genuinely
        // PAID, non-CANCELLED order. A hold written for a FAILED/CANCELLED
        // order is dead money — find_releaseable_orders requires
        // COMPLETED+PAID, so nothing ever releases it, and no refund path
        // flips it (the captured-money-on-dead-order trap).
        if (orderDetails.payment_status !== "PAID" || orderDetails.status === "CANCELLED") {
            console.warn(
                `[Webhook] Suppressing ESCROW_HOLD for order ${razorpayOrderId}: ` +
                `payment_status=${orderDetails.payment_status}, status=${orderDetails.status} — not a fulfillable PAID order.`
            );
            return;
        }

        // Gate on BOTH hold and release rows: a late webhook retry
        // (out-of-order delivery) must never write a fresh PENDING
        // hold row for an order the release scanner already released.
        const { count, error: countError } = await supabase
            .from("escrow_ledger")
            .select("*", { count: "exact", head: true })
            .eq("order_id", orderDetails.id)
            .in("type", ["ESCROW_HOLD", "ESCROW_RELEASE"]);

        if (countError) {
            console.error("[Webhook] escrow_ledger count query failed:", countError);
            // Treat query failure as unsafe to insert to avoid duplicating
            // without explicit concurrency protection.
            return;
        }

        if (!count || count === 0) {
            const farmerTotals = new Map<string, number>();
            for (const item of (orderDetails.order_items as any[]) || []) {
                const farmerId = item.products?.farmer_id as string | undefined;
                if (farmerId) {
                    const itemTotal = Number(item.quantity) * Number(item.price_locked);
                    farmerTotals.set(farmerId, (farmerTotals.get(farmerId) ?? 0) + itemTotal);
                }
            }

            if (farmerTotals.size > 0) {
                const breakdown = Array.from(farmerTotals.entries()).map(
                    ([farmer_id, amount]) => ({ farmer_id, amount })
                );
                const holdAmount = breakdown.reduce((sum, f) => sum + f.amount, 0);
                // Informational only - D-1's authoritative clock is
                // orders.completed_at + 48h (capture-time estimate of
                // the legacy wallet design, kept for ops visibility).
                const scheduledRelease = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

                const { error: holdError } = await supabase
                    .from("escrow_ledger")
                    .insert({
                        order_id: orderDetails.id,
                        type: "ESCROW_HOLD",
                        amount: holdAmount,
                        status: "PENDING",
                        metadata: {
                            farmer_breakdown: breakdown,
                            farmer_tip: orderDetails.farmer_tip ?? 0,
                            scheduled_release_at: scheduledRelease,
                        },
                    });

                if (holdError) {
                    if (holdError.code === "23505") {
                        // Benign race condition: another process wrote the hold
                        console.warn(`[Webhook] ESCROW_HOLD already exists (23505) for order ${razorpayOrderId}`);
                    } else {
                        const errMsg = `[Webhook] escrow_ledger ESCROW_HOLD insert failed: ${holdError.message}`;
                        console.error(errMsg);
                        Sentry.captureMessage(errMsg, "error");
                    }
                } else {
                    if (isRepair) {
                        console.warn(`[Webhook] Wrote missing ESCROW_HOLD (audit repair) for order ${razorpayOrderId}`);
                    } else {
                        console.info(`[Webhook] Wrote ESCROW_HOLD for order ${razorpayOrderId}`);
                    }
                }
            }
        }
    }
}

export async function POST(req: NextRequest) {
    // 🔧 FEATURE #4 FIX: Read body ONCE before try block so it's accessible in catch.
    // Previously body was read inside try (line 14) and again in catch (line 246).
    // The second read returned "" (stream already consumed) → DLQ always got empty body.
    let body = "";
    // S2 (#89): the claim's event id is hoisted so the catch path can
    // release the claim even when the failure happens before the event
    // object is fully destructured below.
    let claimedEventId: string | null = null;
    try {
        body = await req.text();
        const signature = req.headers.get("x-razorpay-signature");
        const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

        if (!signature || !webhookSecret) {
            console.error("[Webhook] Missing signature or webhook secret.");
            Sentry.captureMessage("[Webhook] Missing signature or webhook secret. Probe detected?", "warning");
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        // 🛡️ VERIFY SIGNATURE (r164-D11: dual-secret rotation aware, both constant-time)
        const sigCheck = verifyWebhookSignature(body, signature);
        if (!sigCheck.valid) {
            console.error("[Webhook] Signature verification failed.");
            Sentry.captureMessage("[Webhook] Signature verification failed. Potential replay or key mismatch.", "error");
            return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
        }
        if (sigCheck.usedSecret === "previous") {
            // Rotation observability: still seeing previous-secret traffic means
            // the rotation window has not drained — do not delete the env yet.
            console.warn("[Webhook] Verified with PREVIOUS webhook secret — rotation still draining.");
        }

        const event = JSON.parse(body);
        const { event: eventName, payload, id: eventId } = event;
        claimedEventId = eventId ?? null;

        if (!eventId) {
            console.error("[Webhook] Event ID missing from payload.");
            return NextResponse.json({ error: "Bad Request: Missing event ID" }, { status: 400 });
        }

        // 🛡️ W1 r164-D11 (R-2): event-age freshness window. Razorpay stamps
        // `created_at` in epoch SECONDS on the event envelope. Reject >48h-old
        // events before any database write — the claim row is durability, not
        // freshness. Missing/invalid timestamps are rejected too (fail-closed):
        // an envelope without a verifiable clock cannot prove freshness.
        const eventCreatedAt = Number((event as any).created_at);
        if (!Number.isFinite(eventCreatedAt) || eventCreatedAt <= 0) {
            console.error(`[Webhook] Event ${eventId} has missing/invalid created_at — rejecting (fail-closed).`);
            Sentry.captureMessage(`[Webhook] Event ${eventId} missing/invalid created_at — rejected`, "warning");
            return NextResponse.json({ error: "Bad Request: missing event timestamp" }, { status: 400 });
        }
        const eventAgeMs = Date.now() - eventCreatedAt * 1000;
        if (eventAgeMs > WEBHOOK_MAX_EVENT_AGE_MS) {
            const ageH = (eventAgeMs / 3_600_000).toFixed(1);
            const msg = `[Webhook] Event ${eventId} (${eventName}) is ${ageH}h old — outside the 48h freshness window. Rejected.`;
            console.error(msg);
            Sentry.captureMessage(msg, "warning");
            return NextResponse.json({ error: "Event too old" }, { status: 410 });
        }
        // Future-dated tolerance: clock skew between Razorpay and us. >5min
        // ahead is treated as malformed, not fresh.
        if (eventAgeMs < -5 * 60 * 1000) {
            console.error(`[Webhook] Event ${eventId} is future-dated by ${Math.abs(eventAgeMs / 60000).toFixed(1)}min — rejecting.`);
            return NextResponse.json({ error: "Event timestamp in the future" }, { status: 400 });
        }

        console.warn(`[Webhook] Received event: ${eventName} (ID: ${eventId})`);

        const supabase = getSupabaseServerAdmin();

        // 🛡️ EVENT-LEVEL IDEMPOTENCY check using webhook_events table
        const { data: existingEvent, error: checkError } = await supabase
            .from("webhook_events")
            .select("event_id")
            .eq("event_id", eventId)
            .maybeSingle();

        if (checkError) {
            console.error("[Webhook] Failed to query webhook_events for idempotency:", checkError);
        }

        if (existingEvent) {
            console.warn(`[Webhook] Duplicate event ID detected: ${eventId}. Skipping processing.`);
            return NextResponse.json({ success: true, duplicated: true });
        }

        // Insert into webhook_events to claim this event
        const { error: insertError } = await supabase
            .from("webhook_events")
            .insert({
                event_id: eventId,
                event_type: eventName,
                payload: event
            });

        if (insertError) {
            // If we failed to insert due to unique constraint, it's a duplicate concurrent request
            if (insertError.code === "23505") {
                console.warn(`[Webhook] Concurrent duplicate event ID detected: ${eventId}. Skipping.`);
                return NextResponse.json({ success: true, duplicated: true });
            }
            // S2/R3 (#89): the idempotency layer is unavailable — process the
            // event WITHOUT its dedup guard would risk double-applying money
            // transitions on a retry. Fail loud (503) so Razorpay redelivers
            // and the event re-enters through a healthy claim path.
            console.error("[Webhook] Failed to claim event in webhook_events:", insertError);
            return NextResponse.json({ error: "Failed to claim event" }, { status: 503 });
        }

        if (eventName === "payment.captured") {
            const payment = payload.payment.entity;
            const razorpayOrderId = payment.order_id;
            const razorpayPaymentId = payment.id;

            console.warn(`[Webhook] Payment Captured for Order: ${razorpayOrderId}`);

            // 🛡️ IDEMPOTENCY: Check if order is already paid or exists
            // WO-F14 review round 6 (GPT P1): `id` MUST be in the projection —
            // both capture branches below pass order.id to the RPC, and a real
            // PostgREST row cannot return an unselected field (the Jest mocks
            // used to paper over exactly this).
            const { data: order, error: fetchError } = await supabase
                .from("orders")
                .select("id, payment_status, status, razorpay_payment_id, total_amount")
                .eq("razorpay_order_id", razorpayOrderId)
                .single();

            if (fetchError && (fetchError as any).code !== 'PGRST116') {
                console.error(`[Webhook] Database error fetching order ${razorpayOrderId}:`, fetchError);
                return NextResponse.json({ error: "Database error querying order status" }, { status: 503 });
            }

            if (!order || (fetchError && (fetchError as any).code === 'PGRST116')) {
                console.warn(`[Webhook] Order not found: ${razorpayOrderId}`);
                return NextResponse.json({ success: true }); // Genuinely missing order; acknowledge to stop retries
            }

            if (order.payment_status === "PAID" || order.razorpay_payment_id === razorpayPaymentId) {
                console.warn(`[Webhook] Order ${razorpayOrderId} already processed. Reconciling the coupon leg before acknowledging.`);
                // F-6 (chair review round 3): the duplicate path must RETRY
                // the coupon commit, not skip it — an earlier capture whose
                // coupon leg failed is repaired here (the RPC's already_paid
                // path is the durable reconciliation entry).
                const { data: replay, error: replayError } = await rpcWithPolicy<any>(
                    'capture_razorpay_payment',
                    () => supabase.rpc('capture_razorpay_payment', {
                        p_order_id: order.id,
                        p_razorpay_payment_id: razorpayPaymentId,
                        p_captured_amount: Number(payment.amount || 0),
                    })
                );
                if (replayError) {
                    // S3 pattern: throw so the catch path releases the claim,
                    // DLQs the payload and 503s — Razorpay redelivers and the
                    // reconciliation retries.
                    throw new Error(`capture_razorpay_payment replay failed: ${replayError.message}`);
                }
                if (replay && replay.success === false) {
                    const msg = `[Webhook] Replay capture refused for already-processed order ${razorpayOrderId} (reason=${replay.reason}) — verify in the Razorpay dashboard.`;
                    console.error(msg);
                    Sentry.captureMessage(msg, "error");
                }
                await ensureEscrowHold(supabase, razorpayOrderId, true);
                return NextResponse.json({ success: true });
            }

            // 🛡️ Phase 0a AMOUNT RECONCILIATION (both sides integer paise):
            // the captured payment must cover the order total. Overpayment is
            // accepted (marked PAID + CRITICAL alert for manual reconciliation);
            // UNDERPAYMENT IS NOT — the order stays PENDING (never silently
            // "success-without-pay"), the event is acknowledged to stop
            // Razorpay redelivery, and ops gets a loud signal instead of a
            // 30-minute auto-expiry doing the damage quietly.
            const capturedAmount = Number(payment.amount || 0);
            const orderTotal = Number(order.total_amount || 0);
            if (capturedAmount < orderTotal) {
                const msg = `[Webhook] AMOUNT MISMATCH (underpayment): order ${razorpayOrderId} total ${orderTotal}p, captured ${capturedAmount}p — NOT marking PAID. Manual reconciliation required.`;
                console.error(msg);
                Sentry.captureMessage(msg, "error");
                return NextResponse.json({ success: true, underpaid: true });
            } else if (capturedAmount > orderTotal) {
                const msg = `[Webhook] Amount mismatch (overpayment): order ${razorpayOrderId} total ${orderTotal}p, captured ${capturedAmount}p — marking PAID, manual reconciliation required.`;
                console.warn(msg);
                Sentry.captureMessage(msg, "warning");
            }

            // 1. ATOMIC capture (WO-F14 F-6, chair review round 3): the
            //    guarded PENDING -> PAID flip, the razorpay_payment_id write
            //    and the coupon-reservation commit run in ONE database
            //    transaction (capture_razorpay_payment) — the same guard the
            //    payment-verify route uses, so both race outcomes commit the
            //    coupon exactly once. The previous sequence marked the order
            //    PAID first and treated a coupon-commit failure as
            //    non-fatal, but a linked reservation does NOT free capacity
            //    at expiry, so the failure stranded a paid order with an
            //    uncounted coupon use. The amount checks above are
            //    re-enforced inside the RPC (underpayment never marks PAID).
            const { data: capture, error: captureError } = await rpcWithPolicy<any>(
                'capture_razorpay_payment',
                () => supabase.rpc('capture_razorpay_payment', {
                    p_order_id: order.id,
                    p_razorpay_payment_id: razorpayPaymentId,
                    p_captured_amount: capturedAmount,
                })
            );

            if (captureError) {
                // S3 (#89 pattern): the single transaction rolled back — the
                // order is untouched, no partial state exists. Throw so the
                // catch path releases the claim, DLQs the payload and 503s;
                // Razorpay redelivers and the capture retries cleanly.
                throw new Error(`capture_razorpay_payment failed: ${captureError.message}`);
            }

            if (!capture || capture.success === false) {
                const reason = capture?.reason ?? "unknown";
                if (reason === "order_not_found") {
                    console.warn(`[Webhook] Order not found for captured payment: ${razorpayOrderId} — acknowledging to stop redelivery.`);
                    return NextResponse.json({ success: true });
                }
                // S1-class: captured money on a dead/non-fulfillable order
                // (CANCELLED, FAILED, refund lane, ...). Writing a hold here
                // would be dead money (never released, never refunded). Loud
                // alert for ops; NO hold; acknowledge so Razorpay stops
                // redelivering — ops owns the refund.
                const msg = `[Webhook] payment.captured refused for order ${razorpayOrderId} (reason=${reason}, payment_status=${capture?.payment_status ?? "unknown"}) — captured money on dead order, manual refund required. NO escrow hold written.`;
                console.error(msg);
                Sentry.captureMessage(msg, "error");
                return NextResponse.json({ success: true });
            }

            // 2. Financial audit trail (unchanged responsibility): the
            //    capture-time escrow hold. 'already_paid' means a concurrent
            //    verify/webhook won the transition — audit-repair the hold.
            // 🛡️ FINANCIAL HARDENING: record the capture-time escrow hold.
            // F-1 fix (issue #32 comment 5641607859): this block previously
            // inserted into wallet_ledgers with columns that do not exist on
            // that table (farmer_id/order_id/amount/transaction_type/
            // scheduled_release_at) and ignored the error — a silent no-op
            // since inception. The hold now lives in escrow_ledger, the table
            // that already has exactly this shape, as ONE row per order.
            // Release amounts are ALWAYS aggregated from order_items x
            // price_locked by release_escrow_for_order() (order_items is the
            // system of record; this row is the capture-time audit trail,
            // flipped to RELEASED by the release RPC, or REFUNDED by the
            // release-escrow cron's housekeeping pass). farmer_tip stays in
            // metadata unallocated (Q-1: no invented split rule).
            await ensureEscrowHold(supabase, razorpayOrderId, capture.outcome === 'already_paid');
            // 🔧 FEATURE #3 FIX: Removed decrement_stock RPC call.
            // This RPC does not exist in the database (only reserve_inventory
            // and release_inventory exist). Even if it existed, it would
            // double-decrement — process_checkout already reserves inventory
            // at order creation time. The call was silently failing (error
            // swallowed by catch block returning 200).
            //
            // Stock lifecycle:
            //   1. process_checkout (checkout) → reserve_inventory (decrement)
            //   2. payment.failed (webhook) → fail_order_and_release_inventory
            //      (transactional restore, exactly once per order)
            //   3. payment.captured (webhook) → no action needed (already reserved)
        }

        if (eventName === "payment.failed") {
            const payment = payload.payment.entity;
            const razorpayOrderId = payment.order_id;

            console.warn(`[Webhook] Payment Failed for Order: ${razorpayOrderId}`);

            // R1 (#89): the failed-branch compensation is ONE transactional
            // RPC — PENDING-only guard + FAILED/CANCELLED transition + stock
            // restore + coupon-reservation expiry. The previous
            // read → loop release_inventory → unguarded-UPDATE sequence:
            //   (a) inflated stock once per delivery (blind increment),
            //   (b) cancelled already-PAID orders on late/duplicate events,
            //   (c) left a partial-failure window between restore and flip.
            const { data: failResult, error: rpcError } = await rpcWithPolicy(
                'fail_order_and_release_inventory',
                () => supabase.rpc('fail_order_and_release_inventory', {
                    p_razorpay_order_id: razorpayOrderId,
                })
            );

            if (rpcError) {
                // S3: RPC/circuit failure — the single transaction rolled
                // back, the order is untouched. Throw so the catch path
                // DLQs the payload, releases the claim, and 503s → Razorpay
                // redelivers → clean retry.
                throw new Error(`fail_order_and_release_inventory failed: ${rpcError.message}`);
            }

            const outcome = (failResult as any)?.outcome;
            const observedPaymentStatus = (failResult as any)?.payment_status;

            if ((failResult as any)?.reason === 'order_not_found') {
                console.warn(`[Webhook] Order not found for failed payment: ${razorpayOrderId} — acknowledging to stop redelivery.`);
            } else if (outcome === 'failed') {
                console.warn(`[Webhook] Order ${razorpayOrderId} transitioned FAILED/CANCELLED — stock restored, coupon capacity freed.`);
            } else if (outcome === 'already_cancelled') {
                console.warn(`[Webhook] Order ${razorpayOrderId} was already CANCELLED by another path — payment_status hygiene-flipped, NO second stock restore.`);
            } else if (outcome === 'already_terminal') {
                if (observedPaymentStatus === 'PAID') {
                    // R1-A: money is captured; a late payment.failed must
                    // NEVER cancel a PAID order. Loud alert, no state change.
                    const msg = `[Webhook] payment.failed delivered for PAID order ${razorpayOrderId} — money may be captured. NO state change applied; verify in Razorpay dashboard.`;
                    console.error(msg);
                    Sentry.captureMessage(msg, "error");
                } else {
                    console.warn(`[Webhook] Duplicate payment.failed for terminal order ${razorpayOrderId} (${observedPaymentStatus}) — no-op.`);
                }
            }
        }

        if (eventName === "refund.processed") {
            const refund = payload.refund.entity;
            const razorpayPaymentId = refund.payment_id;

            console.warn(`[Webhook] Refund Processed for Payment: ${razorpayPaymentId}`);

            // S4 (#89): dashboard/initiated refunds previously had NO
            // handler — payment_status stayed PAID and PENDING ESCROW_HOLDs
            // stuck forever (mark_holds_of_refunded_orders only sweeps
            // orders already flipped to REFUNDED). One guarded transactional
            // RPC: PAID → REFUNDED keyed by payment id + hold flip.
            const { error: refundError } = await rpcWithPolicy(
                'mark_order_refunded',
                () => supabase.rpc('mark_order_refunded', {
                    p_razorpay_payment_id: razorpayPaymentId,
                })
            );

            if (refundError) {
                // Untouched state (single transaction) — throw to the catch
                // path for DLQ + claim release + 503 retry.
                throw new Error(`mark_order_refunded failed: ${refundError.message}`);
            }
        }

        // W1 r164-D11 (R-4): explicit fallthrough logging. Previously an
        // unhandled event type (`payment.authorized`, `order.paid`,
        // `settlement.processed`, `dispute.created`, ...) fell through
        // SILENTLY to the success return — invisible coverage gap. Now every
        // unhandled type is logged once per event id (idempotency-claimed
        // above) so ops can see exactly which lanes lack handlers.
        const HANDLED_EVENT_TYPES = new Set([
            "payment.captured",
            "payment.failed",
            "refund.processed",
        ]);
        if (!HANDLED_EVENT_TYPES.has(eventName)) {
            console.warn(
                `[Webhook] UNHANDLED event type '${eventName}' (ID: ${eventId}) — acknowledged without processing. ` +
                `Add a handler or extend the coverage matrix.`
            );
            Sentry.captureMessage(`[Webhook] Unhandled event type: ${eventName}`, "info");
        }

        // R4 hygiene (#89): if a previous delivery of this event was DLQ'd
        // and THIS delivery succeeded, clear the stale row so ops doesn't
        // re-replay an already-applied event. Best-effort — failures here
        // must not fail an otherwise-successful processing pass.
        try {
            await supabase.from("webhook_dead_letter").delete().eq("event_id", eventId);
        } catch (dlqCleanupErr) {
            console.warn(`[Webhook] Stale-DLQ cleanup failed for ${eventId}:`, dlqCleanupErr);
        }

        return NextResponse.json({ success: true });

    } catch (err: any) {
        console.error("[Webhook] Processing error:", err);
        Sentry.captureException(err);

        // S2 (#89): release the claim BEFORE the retry arrives — the old
        // claim-before-process ordering made every Razorpay retry short-
        // circuit on the existing claim row ("duplicate" no-op), so any
        // transient processing failure permanently lost the event.
        try {
            const supabase = getSupabaseServerAdmin();
            if (claimedEventId) {
                await supabase.from("webhook_events").delete().eq("event_id", claimedEventId);
            }
        } catch (claimReleaseErr) {
            console.error("[Webhook] CRITICAL: failed to release event claim:", claimReleaseErr);
            Sentry.captureException(claimReleaseErr);
        }

        // Fallback to Dead Letter Queue (DLQ) to prevent data loss
        try {
            // 🔧 FEATURE #4 FIX: Use cached body instead of re-reading req.text().
            // The stream was already consumed at line 18. Re-reading returns "".
            const rawBody = body;
            let parsedEvent: any = null;
            try {
                parsedEvent = JSON.parse(rawBody || "{}");
            } catch {}

            const supabase = getSupabaseServerAdmin();
            await supabase.from("webhook_dead_letter").insert({
                event_id: parsedEvent?.id || `failed_${Date.now()}`,
                event_type: parsedEvent?.event || "unknown_failure",
                payload: parsedEvent || { raw_body: rawBody },
                error_message: err?.message || String(err)
            });
            console.warn("[Webhook] Successfully backup payload in Dead Letter Queue (DLQ).");
        } catch (dlqErr) {
            console.error("[Webhook] CRITICAL: Failed to write to Dead Letter Queue:", dlqErr);
            Sentry.captureException(dlqErr);
        }

        // Return 503 Service Unavailable on internal errors so Razorpay automatically retries
        return NextResponse.json({ error: 'Internal processing error, please retry' }, { status: 503 });
    }
}
