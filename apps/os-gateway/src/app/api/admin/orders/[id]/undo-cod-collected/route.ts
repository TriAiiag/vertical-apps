import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { isValidTransition, canUndoCodPaid, PaymentMethod, PaymentStatus } from '@/lib/payments/payment-state-machine';

const SESSION_COOKIE = "jayeone_admin_session";

/**
 * 🔧 FEATURE v9 #3: Undo Mark Cash Collected (COD)
 * POST /api/admin/orders/[id]/undo-cod-collected
 * Transitions COD_PAID → COD_PENDING within 24h window.
 */
export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id: orderId } = await params;
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
    if (!await verifyAdminSession(sessionCookie)) return apiError("Unauthorized", 401);

    const supabaseAdmin = getSupabaseServerAdmin();
    const { data: order, error: fetchError } = await supabaseAdmin
        .from('orders').select('payment_method, payment_status, updated_at').eq('id', orderId).single();
    if (fetchError || !order) return apiError("Order not found", 404);

    const paymentMethod = (order.payment_method || 'RAZORPAY') as PaymentMethod;
    const fromStatus = order.payment_status as PaymentStatus;
    const toStatus: PaymentStatus = 'COD_PENDING';

    if (!isValidTransition(paymentMethod, fromStatus, toStatus)) {
        return apiError(`Invalid transition: ${paymentMethod} ${fromStatus} → ${toStatus}`, 400);
    }
    if (!canUndoCodPaid(order.updated_at)) {
        return apiError("Undo window expired (24h). Use the dispute flow.", 403);
    }

    // One database transaction reverses the payment state, reopens a
    // previously committed coupon reservation (and decrements current_uses),
    // and reverses the COD escrow hold. The RPC rechecks the 24h window and
    // COD_PAID state under the order row lock.
    const { data: undoResult, error: undoError } = await supabaseAdmin.rpc(
        'undo_cod_collected_order',
        { p_order_id: orderId }
    );

    if (undoError || undoResult?.success === false) {
        const reason = undoResult?.reason || undoError?.message || 'COD undo failed';
        const statusCode = reason === 'undo_window_expired' ? 403 : 409;
        return apiError(reason, statusCode);
    }

    return apiSuccess({
        order: { id: orderId, payment_status: 'COD_PENDING' },
        message: "Undone. Order is back to COD_PENDING."
    });
}
