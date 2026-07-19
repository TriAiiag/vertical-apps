import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { isValidTransition, PaymentMethod, PaymentStatus } from '@/lib/payments/payment-state-machine';

const SESSION_COOKIE = "jayeone_admin_session";

/**
 * 🔧 FEATURE v9 #3: Mark Cash Collected (COD)
 * POST /api/admin/orders/[id]/mark-cod-collected
 * Transitions COD_PENDING → COD_PAID. Atomic guard prevents double-flip.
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
        .from('orders').select('payment_method, payment_status').eq('id', orderId).single();
    if (fetchError || !order) return apiError("Order not found", 404);

    const paymentMethod = (order.payment_method || 'RAZORPAY') as PaymentMethod;
    const fromStatus = order.payment_status as PaymentStatus;
    const toStatus: PaymentStatus = 'COD_PAID';

    if (!isValidTransition(paymentMethod, fromStatus, toStatus)) {
        return apiError(`Invalid transition: ${paymentMethod} ${fromStatus} → ${toStatus}`, 400);
    }

    const { data: updated, error: updateError } = await supabaseAdmin
        .from('orders').update({ payment_status: 'COD_PAID' })
        .eq('id', orderId).eq('payment_status', 'COD_PENDING')
        .select('id, payment_status, updated_at').single();

    if (updateError || !updated) return apiError("Concurrent update conflict. Refresh and retry.", 409);
    return apiSuccess({ order: updated, message: "Marked as cash collected. Undo available for 24h." });
}
