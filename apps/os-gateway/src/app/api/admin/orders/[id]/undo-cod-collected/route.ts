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
 *
 * WO-E F-02 (r234, issue #103): the entire mutation now lives in ONE
 * database transaction — the undo_cod_collection RPC — instead of the old
 * two-statement route (flip payment_status, then reverse the ESCROW_HOLD
 * with only a console.error on failure: a corrupted ledger under a green
 * 200). The RPC rechecks every guard under FOR UPDATE: COD rail + COD_PAID
 * state, the 24h window, fulfillment status (COMPLETED/CANCELLED refuse),
 * and settlement (ESCROW_RELEASE / payouts rows refuse), then flips the
 * payment status AND reverses the hold atomically. The r242 hardening adds
 * the dedicated cod_collected_at clock (the window no longer resets on
 * unrelated order updates) and the hold-row invariant: a post-r242
 * collection with zero reversible holds refuses (hold_invariant_violation)
 * instead of silently succeeding; a legacy pre-r242 collection without a
 * hold row succeeds but reports hold_invariant: 'legacy_no_hold'.
 *
 * This route keeps only the cheap pre-checks for fast-fail UX; the RPC is
 * the authority under lock. Refusal reasons map to honest status codes.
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
        // Cheap UX pre-check on the legacy clock; the RPC uses the dedicated
        // cod_collected_at stamp when present (r242) and rechecks under lock.
        return apiError("Undo window expired (24h). Use the dispute flow.", 403);
    }

    // The single-transaction authority. Refusals are structured reasons,
    // not exceptions — mapped below. A transport-level error (exception /
    // error payload) is surfaced as 500: never success-with-corruption.
    const { data: rpcResult, error: rpcError } = await supabaseAdmin
        .rpc('undo_cod_collection', { p_order_id: orderId });

    if (rpcError) {
        console.error('[UndoCODCollected] undo_cod_collection RPC failed:', rpcError.message);
        return apiError("Undo failed at the database layer. Nothing was changed.", 500);
    }
    if (!rpcResult || typeof rpcResult !== 'object') {
        console.error('[UndoCODCollected] RPC returned no result object:', rpcResult);
        return apiError("Undo returned an unexpected result. Nothing was changed.", 500);
    }

    const result = rpcResult as {
        undone?: boolean;
        reason?: string;
        order_status?: string;
        payment_status?: string;
        holds_reversed?: number;
        hold_invariant?: string;
    };

    if (result.undone) {
        return apiSuccess({
            order: { id: orderId, payment_status: 'COD_PENDING' },
            holds_reversed: result.holds_reversed ?? 0,
            hold_invariant: result.hold_invariant ?? 'ok',
            message: result.hold_invariant === 'legacy_no_hold'
                ? "Undone. Order is back to COD_PENDING. NOTE: this order predates the escrow audit trail — no hold row existed to reverse (legacy_no_hold)."
                : "Undone. Order is back to COD_PENDING; the escrow hold is reversed.",
        });
    }

    switch (result.reason) {
        case 'not_cod_rail':
            return apiError("Invalid transition (not_cod_rail): order is not on the COD rail.", 400);
        case 'not_cod_paid':
            // The route pre-checked the transition; a mismatch here means a
            // concurrent writer moved the row between read and lock.
            return apiError("Concurrent update conflict (not_cod_paid). Refresh and retry.", 409);
        case 'undo_window_expired':
            return apiError("Undo window expired (undo_window_expired, 24h). Use the dispute flow.", 403);
        case 'order_terminal':
            return apiError(
                `Order is ${result.order_status ?? 'terminal'} (order_terminal) — cash collection can no longer be undone. Use the dispute flow.`,
                409,
            );
        case 'already_released':
            return apiError("Escrow already released (already_released) — undo would corrupt the settlement ledger.", 409);
        case 'already_paid_out':
            return apiError("Farmer payout already exists (already_paid_out) — undo would corrupt the payout ledger.", 409);
        case 'hold_invariant_violation':
            // A post-r242 collection ALWAYS writes an ESCROW_HOLD in the same
            // transaction; zero reversible holds means the audit trail is
            // broken. Refuse loudly, change nothing, and escalate.
            console.error('[UndoCODCollected] hold invariant violation for order', orderId);
            return apiError(
                "Escrow audit trail inconsistent (hold_invariant_violation) — a collection record exists but no hold row does. Nothing was changed; this needs manual investigation.",
                409,
            );
        default:
            console.error('[UndoCODCollected] RPC refused with unknown reason:', result.reason);
            return apiError(`Undo refused by the database guard (${result.reason ?? 'unknown'}). Nothing was changed.`, 409);
    }
}
