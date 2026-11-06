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
    const { data: updated, error: updateError } = await supabaseAdmin
        .from('orders').select('payment_method, payment_status').eq('id', orderId).single();
    if (updateError || !updated) return apiError("Order not found", 404);

    const paymentMethod = (updated.payment_method || 'RAZORPAY') as PaymentMethod;
    const fromStatus = updated.payment_status as PaymentStatus;
    const toStatus: PaymentStatus = 'COD_PAID';

    if (!isValidTransition(paymentMethod, fromStatus, toStatus)) {
        return apiError(`Invalid transition: ${paymentMethod} ${fromStatus} → ${toStatus}`, 400);
    }

    // WO-F14 (adversarial review F-2): the complete collection — guarded
    // COD_PENDING -> COD_PAID flip, coupon-reservation commit (current_uses+1)
    // and the capture-time ESCROW_HOLD audit row (insert, or reopen of the
    // REVERSED hold written by a collect->undo cycle) — runs in ONE database
    // transaction (collect_cod_order). The previous three-operation sequence
    // logged coupon/escrow failures and still reported success, which could
    // leave a collected order whose coupon use is never counted (over-
    // redemption beyond max_uses) or whose escrow hold is missing. Any
    // failure now aborts ALL of it and the route fails loud.
    const { data: collectResult, error: collectError } = await supabaseAdmin.rpc(
        'collect_cod_order',
        { p_order_id: orderId }
    );

    if (collectError || collectResult?.success === false) {
        const reason = collectResult?.reason || collectError?.message || 'COD collection failed';
        const statusCode = reason === 'order_not_found' ? 404
            : reason === 'invalid_cod_payment_state' ? 409
            // WO-F14 F-8 (chair review round 3): cash is only collected at a
            // delivery/collection stage — advance the order first.
            : reason === 'order_not_in_collection_stage' ? 409
            : reason === 'not_a_cod_order' || reason === 'order_cancelled' ? 400
            : 409;
        console.error('[MarkCODCollected] atomic collection failed:', reason);
        return apiError(`COD collection failed: ${reason}`, statusCode);
    }

    return apiSuccess({
        order: { id: orderId, payment_status: 'COD_PAID' },
        message: "Marked as cash collected. Undo available for 24h."
    });
}
