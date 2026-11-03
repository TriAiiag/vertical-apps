import { NextRequest, NextResponse } from "next/server";
import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { FEATURE_FLAGS as featureFlags } from "@/lib/feature-flags";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { sendTrackedWhatsApp } from "@/lib/os/whatsapp";
const SESSION_COOKIE = "jayeone_admin_session";

export const POST = withErrorMonitoring(async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) => {
    const { id: orderId } = await params;
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;

    if (!await verifyAdminSession(sessionCookie)) {
        return apiError("Unauthorized", 401);
    }

    // Rate limit: max 3 refund attempts per minute per IP
    const ip = getClientIP(req as any);
    const isLimited = await checkRateLimit(ip, 'admin_refund', 3, 60 * 1000);
    if (isLimited) {
        return apiError("Rate limit exceeded. Please wait before retrying.", 429);
    }

    let originalStatus = 'PAID';

    try {
        const body = await req.json().catch(() => ({}));
        const amount = body.amount; // optional, for partial refunds

        const supabaseAdmin = getSupabaseServerAdmin();

        // 1. Check order status
        const { data: order, error: fetchError } = await supabaseAdmin
            .from('orders')
            .select('id, payment_status, total_amount, razorpay_order_id, customer_phone, customer_id')
            .eq('id', orderId)
            .single();

        if (fetchError || !order) {
            return apiError("Order not found", 404);
        }

        // The previous extra eligibility comparison used an order.status
        // value that is not a payment_status value, so it never matched.
        // Only PAID orders are refund-eligible.
        if (order.payment_status !== 'PAID') {
            return apiError("Order is not eligible for refund", 400);
        }
        
        if (amount && amount > order.total_amount) {
            return apiError("Refund exceeds order total", 400);
        }

        // Phase 0a: `amount` (request body) and order.total_amount are INTEGER
        // PAISE. Full refund = total_amount verbatim; partial-refund amounts
        // from admin tooling must also be sent in paise.
        const refundAmount = amount ? amount : order.total_amount;
        originalStatus = order.payment_status;

        // 2. Lock as REFUND_INITIATED atomically (value is now legal via
        // the orders_payment_status_allowed constraint)
        const { data: updatedOrder, error: updateError } = await supabaseAdmin
            .from('orders')
            .update({ payment_status: 'REFUND_INITIATED' })
            .eq('id', orderId)
            .eq('payment_status', 'PAID')
            .select('id');
            
        if (updateError || !updatedOrder || updatedOrder.length === 0) {
             return apiError("Order status changed concurrently. Please try again.", 409);
        }

        // WO-D P0-1 (r228, issue #103): refuse refunds on settled orders.
        //
        // BEFORE this guard, an order released to farmer payout kept
        // payment_status='PAID' (release never touches it), so this route
        // would queue a gateway refund for money already paid out — the
        // platform pays twice. Checked AFTER the atomic claim, so the
        // refund-vs-release race is closed by construction on BOTH sides:
        //   refund first  → release RPC rechecks payment_status under FOR
        //                   UPDATE, sees REFUND_INITIATED, refuses;
        //   release first → this EXISTS check sees ESCROW_RELEASE/payouts,
        //                   we roll back to PAID and refuse.
        // (The customer-cancel route is structurally safe: cancellable
        // statuses are pre-COMPLETED, release requires COMPLETED+48h —
        // the sets are disjoint; see 20260826000000 cancel contract.)
        const { data: settlement } = await supabaseAdmin
            .from('escrow_ledger')
            .select('id, type')
            .eq('order_id', orderId)
            .eq('type', 'ESCROW_RELEASE')
            .limit(1);
        const releasedViaLedger = (settlement?.length ?? 0) > 0;

        let releasedViaPayouts = false;
        if (!releasedViaLedger) {
            const { data: payoutRows } = await supabaseAdmin
                .from('payouts')
                .select('id')
                .eq('order_id', orderId)
                .limit(1);
            releasedViaPayouts = (payoutRows?.length ?? 0) > 0;
        }

        if (releasedViaLedger || releasedViaPayouts) {
            await supabaseAdmin.from('orders')
                .update({ payment_status: originalStatus })
                .eq('id', orderId)
                .eq('payment_status', 'REFUND_INITIATED');
            return NextResponse.json({
                success: false,
                queued: false,
                error: 'Order already settled to farmer payout. Refunding would pay twice — use the dispute flow / manual clawback instead.'
            }, { status: 409 });
        }

        // 3. Queue the refund — cron will process it safely (fail-loud + status
        // rollback: a missing escrow_ledger table previously made this insert fail
        // SILENTLY while the route answered {queued:true} and stranded the order at
        // REFUND_INITIATED with nothing queued - r89 P7 runtime proof)
        const { error: refundQueueError } = await supabaseAdmin
            .from('escrow_ledger')
            .insert({
                order_id: orderId,
                type: 'ESCROW_REFUND',
                amount: refundAmount,
                status: 'PENDING',
                metadata: { razorpay_order_id: order.razorpay_order_id }
            });
        if (refundQueueError) {
            console.error('[Admin Refund] Refund queue write failed (rolling back status):', refundQueueError);
            await supabaseAdmin.from('orders')
                .update({ payment_status: originalStatus })
                .eq('id', orderId);
            return NextResponse.json({
                success: false,
                queued: false,
                error: 'Refund queue is unavailable (escrow_ledger write failed). Order status was restored - fix the table before retrying.'
            }, { status: 503 });
        }

        // A3: Queued notification fired only on successful ESCROW_REFUND insert
        if (order.customer_phone) {
            const shortId = orderId.slice(-6).toUpperCase();
            const refundQueuedMsg = `💳 మీ ఆర్డర్ #${shortId} రీఫండ్ ప్రక్రియ ప్రారంభమైంది. (Refund initiated for Order #${shortId}.)\n` +
                `మొత్తం (Amount): ₹${(refundAmount / 100).toFixed(2)}\n` +
                `బ్యాంకు ఖాతాలో 5-7 పని దినాలలో జమ అవుతుంది. (Will be credited to original payment method in 5-7 business days.)`;

            let customerUserId: string | null = null;
            if (order.customer_id) {
                const { data: cRow } = await supabaseAdmin
                    .from('customers')
                    .select('user_id')
                    .eq('id', order.customer_id)
                    .single();
                customerUserId = cRow?.user_id ?? null;
            }

            await sendTrackedWhatsApp({
                orderId,
                to: order.customer_phone,
                text: refundQueuedMsg,
                status: 'REFUND_QUEUED',
                customerUserId,
                shortId,
            }).catch(err => console.error('[RefundAPI] notify queued failed:', err));
        }

        // 4. Loyalty points reversal
        if (featureFlags.loyaltyPoints) {
            const { data: orderDetails } = await supabaseAdmin
                .from('orders')
                .select('customer_id')
                .eq('id', orderId)
                .single();
                
            if (orderDetails && orderDetails.customer_id) {
                // Phase 0a: refundAmount is paise — 1 point per ₹10 = per 1000p.
                const pointsToReverse = Math.floor(refundAmount / 1000);
                await supabaseAdmin
                    .from('loyalty_ledger')
                    .insert({
                        customer_id: orderDetails.customer_id,
                        order_id: orderId,
                        points: -pointsToReverse,
                        type: 'REFUND_REVERSAL',
                        description: `Points reversed for refund of order ${orderId}`
                    });
            }
        }

        return apiSuccess({ queued: true });

    } catch (err: any) {
        console.error("[RefundAPI] Refund error:", err.message);
        
        // Try to revert state
        const supabaseAdmin = getSupabaseServerAdmin();
        await supabaseAdmin.from('orders').update({ payment_status: originalStatus }).eq('id', orderId);

        return apiError("Refund failed due to an internal error", 500);
    }
}, { route: '/api/admin/orders/[id]/refund', method: 'POST' });
