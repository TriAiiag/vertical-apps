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

    const { data: updated, error: updateError } = await supabaseAdmin
        .from('orders').update({ payment_status: 'COD_PENDING' })
        .eq('id', orderId).eq('payment_status', 'COD_PAID')
        .select('id, payment_status').single();

    if (updateError || !updated) return apiError("Concurrent update conflict. Refresh and retry.", 409);

    // WO-D P0-3 (r228): the 24h undo reverses the cash-collection claim, so
    // the ESCROW_HOLD written at collection must not keep reading PENDING —
    // the platform no longer holds that money. Flip to REVERSED (ledger rows
    // are never deleted; reversal is an append-of-state, same discipline as
    // mark_holds_of_refunded_orders).
    const { error: holdFlipError } = await supabaseAdmin
        .from('escrow_ledger')
        .update({ status: 'REVERSED', processed_at: new Date().toISOString() })
        .eq('order_id', orderId)
        .eq('type', 'ESCROW_HOLD')
        .eq('status', 'PENDING');
    if (holdFlipError) {
        console.error('[UndoCODCollected] ESCROW_HOLD reversal failed:', holdFlipError.message);
    }

    return apiSuccess({ order: updated, message: "Undone. Order is back to COD_PENDING." });
}
