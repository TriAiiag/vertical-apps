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
        .from('orders').select('payment_method, payment_status, total_amount, razorpay_order_id').eq('id', orderId).single();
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

    // COD cash collection is the payment-success event for this rail. Commit
    // any coupon reservation only after the guarded COD_PENDING -> COD_PAID
    // transition has won; the RPC is idempotent and shares the online path.
    const { data: couponCommit, error: couponCommitError } = await supabaseAdmin.rpc(
        'commit_coupon_for_order',
        { p_order_id: orderId }
    );
    if (couponCommitError || couponCommit?.success === false) {
        console.error('[MarkCODCollected] Coupon reservation commit failed:', couponCommitError?.message || couponCommit?.reason);
    }

    // WO-D P0-3 (r228, issue #103): cash collected = the platform now HOLDS
    // the farmer's money — write the capture-time ESCROW_HOLD audit row so
    // the COD rail joins the same escrow chain the Razorpay webhook writes.
    // release_escrow_for_order flips it PENDING -> RELEASED at settlement;
    // the unique index uq_escrow_hold_per_order backstops double-writes (the
    // atomic COD_PENDING->COD_PAID flip above already serializes this route,
    // so a violation here means a cross-writer bug we WANT to hear about).
    const { error: holdError } = await supabaseAdmin
        .from('escrow_ledger')
        .insert({
            order_id: orderId,
            type: 'ESCROW_HOLD',
            amount: order.total_amount, // cash in hand (paise)
            status: 'PENDING',
            metadata: {
                rail: 'COD',
                written_by: 'mark-cod-collected',
                razorpay_order_id: order.razorpay_order_id ?? null,
            },
        });
    if (holdError) {
        // Fail-loud but non-blocking: the money state is already correct
        // (COD_PAID); a missing hold row does not block release (the RPC
        // is self-healing per 20260912000000) — but the audit trail gap
        // must be visible to operators.
        console.error('[MarkCODCollected] ESCROW_HOLD audit write failed:', holdError.message);
    }

    return apiSuccess({ order: updated, message: "Marked as cash collected. Undo available for 24h." });
}
