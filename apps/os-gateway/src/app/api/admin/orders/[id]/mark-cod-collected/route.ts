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
 *
 * WO-E F-02 (r242): the flip, the dedicated cod_collected_at stamp and the
 * capture-time ESCROW_HOLD audit row now commit in ONE database transaction
 * (mark_cod_collection RPC). The old route wrote the hold in a second,
 * separate statement and only console.error'd on failure — which is exactly
 * how COD_PAID orders without a hold row (the ambiguous legacy case the undo
 * RPC used to paper over) were produced. Refusals are structured reasons;
 * only a transport-level error 500s.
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
        .from('orders').select('payment_method, payment_status, razorpay_order_id').eq('id', orderId).single();
    if (fetchError || !order) return apiError("Order not found", 404);

    const paymentMethod = (order.payment_method || 'RAZORPAY') as PaymentMethod;
    const fromStatus = order.payment_status as PaymentStatus;
    const toStatus: PaymentStatus = 'COD_PAID';

    // Cheap UX pre-check; the RPC rechecks under lock.
    if (!isValidTransition(paymentMethod, fromStatus, toStatus)) {
        return apiError(`Invalid transition: ${paymentMethod} ${fromStatus} → ${toStatus}`, 400);
    }

    // The single-transaction authority.
    const { data: result, error: rpcError } = await supabaseAdmin
        .rpc('mark_cod_collection', { p_order_id: orderId });
    if (rpcError) {
        console.error('[MarkCODCollected] mark_cod_collection RPC failed:', rpcError.message);
        return apiError("Cash collection failed to record. Nothing was changed.", 500);
    }

    const r = (result ?? {}) as {
        marked?: boolean;
        reason?: string;
        payment_status?: string;
    };
    if (!r.marked) {
        return apiError(
            `Collection refused by the database guard (${r.reason ?? 'unknown'}). Refresh and retry.`,
            409
        );
    }

    return apiSuccess({
        order: { id: orderId, payment_status: r.payment_status ?? 'COD_PAID' },
        message: "Marked as cash collected. Undo available for 24h.",
    });
}
