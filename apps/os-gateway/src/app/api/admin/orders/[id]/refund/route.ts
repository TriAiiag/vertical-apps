import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import Razorpay from "razorpay";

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

    let originalStatus = 'PAID';

    try {
        const body = await req.json().catch(() => ({}));
        const amount = body.amount; // optional, for partial refunds

        const supabaseAdmin = getSupabaseServerAdmin();

        // 1. Check order status
        const { data: order, error: fetchError } = await supabaseAdmin
            .from('orders')
            .select('id, payment_status, total_amount, razorpay_order_id')
            .eq('id', orderId)
            .single();

        if (fetchError || !order) {
            return apiError("Order not found", 404);
        }

        if (order.payment_status !== 'PAID' && order.payment_status !== 'COMPLETED') {
            return apiError("Order is not eligible for refund", 400);
        }
        
        if (amount && amount > order.total_amount) {
            return apiError("Refund exceeds order total", 400);
        }

        const refundAmount = amount ? amount : order.total_amount;
        originalStatus = order.payment_status;

        // 2. Lock as REFUND_INITIATED atomically
        const { data: updatedOrder, error: updateError } = await supabaseAdmin
            .from('orders')
            .update({ payment_status: 'REFUND_INITIATED' })
            .eq('id', orderId)
            .in('payment_status', ['PAID', 'COMPLETED'])
            .select('id');
            
        if (updateError || !updatedOrder || updatedOrder.length === 0) {
             return apiError("Order status changed concurrently. Please try again.", 409);
        }

        // 3. Call Razorpay
        if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
            // Revert state if credentials missing
            await supabaseAdmin.from('orders').update({ payment_status: order.payment_status }).eq('id', orderId);
            return apiError("Razorpay credentials missing", 500);
        }

        const razorpay = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET,
        });

        const payments = await razorpay.orders.fetchPayments(order.razorpay_order_id);
        const capturedPayment = payments.items.find((p: any) => p.status === 'captured');

        if (!capturedPayment) {
            await supabaseAdmin.from('orders').update({ payment_status: order.payment_status }).eq('id', orderId);
            return apiError("No captured payment found for this order", 400);
        }

        const rzpRefund = await razorpay.payments.refund(capturedPayment.id, {
            amount: refundAmount * 100, // paise
            notes: { idempotency_key: `refund_${orderId}_${capturedPayment.id}` }
        });

        // 4. Mark REFUNDED and write ESCROW_REFUND
        await supabaseAdmin
            .from('orders')
            .update({ payment_status: 'REFUNDED' })
            .eq('id', orderId);

        await supabaseAdmin
            .from('escrow_ledger')
            .insert({
                order_id: orderId,
                type: 'ESCROW_REFUND',
                amount: refundAmount,
                status: 'COMPLETED',
                metadata: { razorpay_refund_id: rzpRefund.id }
            });

        return apiSuccess({ refunded: true, refundId: rzpRefund.id });

    } catch (err: any) {
        console.error("[RefundAPI] Refund error:", err.message);
        
        // Try to revert state
        const supabaseAdmin = getSupabaseServerAdmin();
        await supabaseAdmin.from('orders').update({ payment_status: originalStatus }).eq('id', orderId);

        return apiError("Refund failed due to an internal error", 500);
    }
}
