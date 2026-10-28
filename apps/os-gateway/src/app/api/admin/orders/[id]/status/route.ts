import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { sendTrackedWhatsApp } from '@/lib/os/whatsapp';
import { NotificationSender } from '@/lib/services/notification-sender';

const STATUS_MESSAGES: Record<string, string> = {
  OUT_FOR_DELIVERY: `🚚 మీ ఆర్డర్ #{{shortId}} డెలివరీకి బయలుదేరింది! (Your order #{{shortId}} is out for delivery! Should arrive within 2-4 hours.)`,
  COMPLETED: `✅ ఆర్డర్ #{{shortId}} డెలివరీ పూర్తయింది! (Order #{{shortId}} delivered! Thank you for supporting natural farming. 🌿)\nరేట్ చేయండి (Rate us): {{siteUrl}}/store/receipt/{{orderId}}`,
  CANCELLED: `❌ మీ ఆర్డర్ #{{shortId}} రద్దు చేయబడింది. (Order #{{shortId}} was cancelled. Contact us at hello@triaiiag.com for help.)`,
};

const SESSION_COOKIE = "jayeone_admin_session";

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id: orderId } = await params;
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;

    if (!await verifyAdminSession(sessionCookie)) {
        return apiError("Unauthorized", 401);
    }

    try {
        const { status } = await req.json();

        // Fix: Removed 'DELIVERED'. Must use 'COMPLETED'.
        // r134 (#103): IN_VERIFICATION is a real state between PENDING_HARVEST and
        // HARVESTED (20260826000000 D1) — the dashboard's Move-to flow walks it.
        // A2: CANCELLED added to admin status transition whitelist
        if (!status || !['HARVESTED', 'IN_VERIFICATION', 'OUT_FOR_DELIVERY', 'COMPLETED', 'CANCELLED'].includes(status)) {
            return apiError("Invalid status", 400);
        }

        const supabaseAdmin = getSupabaseServerAdmin();

        // 1. Fetch current status for transition guard (prevents repeated re-notification)
        const { data: existingOrder, error: fetchErr } = await supabaseAdmin
            .from('orders')
            .select('id, status, customer_id, customer_phone, total_amount, payment_method, payment_status, razorpay_order_id')
            .eq('id', orderId)
            .single();

        if (fetchErr || !existingOrder) {
            return apiError("Order not found", 404);
        }
        const oldStatus = existingOrder.status;

        // 2. State Mutation: If cancelling, invoke cancel_order_and_restore_stock RPC
        // to atomically restore inventory, release coupon burn, and guard terminal states.
        let order: any;
        if (status === 'CANCELLED') {
            const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc(
                'cancel_order_and_restore_stock',
                { p_order_id: orderId }
            );

            if (rpcError || (rpcData && rpcData.success === false)) {
                const reason = rpcData?.reason || rpcError?.message || 'Failed to cancel order';
                const statusCode = reason === 'order_not_cancellable' ? 409 : 400;
                return apiError(`Cancellation rejected: ${reason}`, statusCode);
            }

            const { data: refreshedOrder, error: refErr } = await supabaseAdmin
                .from('orders')
                .select('*')
                .eq('id', orderId)
                .single();

            if (refErr || !refreshedOrder) {
                return apiError('Order cancelled but failed to refresh record', 500);
            }
            order = refreshedOrder;

            // Auto-queue escrow refund if payment was already captured
            if (existingOrder.payment_method === 'RAZORPAY' && existingOrder.payment_status === 'PAID') {
                const { error: refundQueueError } = await supabaseAdmin.from('escrow_ledger').insert({
                    order_id: orderId,
                    type: 'ESCROW_REFUND',
                    amount: existingOrder.total_amount,
                    status: 'PENDING',
                    metadata: { razorpay_order_id: existingOrder.razorpay_order_id, source: 'admin_status_cancellation' }
                });
                if (refundQueueError) {
                    console.error('[OrderStatusAPI] Refund queue insert failed:', refundQueueError);
                }
            }
        } else {
            // Update status via Service Role for active delivery progression
            const { data, error } = await supabaseAdmin
                .from('orders')
                .update({ status })
                .eq('id', orderId)
                .select()
                .single();

            if (error) {
                console.error("[OrderStatusAPI] Error updating order:", error.message);
                return apiError(error.message);
            }
            order = data;
        }
        // Only notify on actual state transition (entry guard)
        if (oldStatus !== status && STATUS_MESSAGES[status] && order.customer_phone) {
            let customerUserId: string | null = null;
            if (existingOrder.customer_id) {
                const { data: cRow } = await supabaseAdmin
                    .from('customers')
                    .select('user_id')
                    .eq('id', existingOrder.customer_id)
                    .single();
                customerUserId = cRow?.user_id ?? null;
            }

            const shortId = order.id.slice(-6).toUpperCase();
            const msg = STATUS_MESSAGES[status]
                .replace('{{shortId}}', shortId)
                .replace('{{orderId}}', order.id)
                .replace('{{siteUrl}}', process.env.NEXT_PUBLIC_SITE_URL || '');
            
            await sendTrackedWhatsApp({
                orderId: order.id,
                to: order.customer_phone,
                text: msg,
                status,
                customerUserId,
                shortId,
            }).catch(err => console.error('[OrderStatusAPI] Status notify failed:', err));

            // FCM push overlay for authenticated users on CANCELLED
            if (customerUserId && status === 'CANCELLED') {
                await NotificationSender.sendPushToUser(customerUserId, {
                    title: 'Jayeon OS',
                    body: `Order #${shortId} was cancelled.`,
                    link: `/track/${order.id}`,
                }).catch(err => console.error('[OrderStatusAPI] FCM cancel push failed:', err));
            }
        }

        return apiSuccess({ data: order });

    } catch (err: any) {
        console.error("[OrderStatusAPI] Unhandled error:", err.message);
        return apiError("Server error");
    }
}
