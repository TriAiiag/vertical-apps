/**
 * 🔧 FEATURE v9 #3: COD Payment State Machine
 * WO-D (r228, issue #103): extended to the full payment vocabulary so every
 * writer can share one transition authority (previously this file knew only
 * the 5 happy-path states; refund states lived implicitly in route guards).
 *
 * Pure functions that validate payment_status transitions. Extracted as
 * pure functions (no Supabase, no React) so the L1 property test can
 * exercise them deterministically.
 *
 * STATE MACHINE (matches the DB CHECK vocabulary — 8 states):
 *   RAZORPAY rail: PENDING → PAID | FAILED; PAID → FAILED
 *                  PAID → REFUND_INITIATED (refund claim — admin route)
 *                  REFUND_INITIATED → REFUNDED | PARTIALLY_REFUNDED
 *                    (terminal — one refund per order, DB-enforced by
 *                    uniq_order_refund; second adjustment = dispute flow)
 *                  REFUND_INITIATED → PAID (queue-write failure rollback)
 *   COD rail: COD_PENDING → COD_PAID; COD_PAID → COD_PENDING (within 24h)
 *   CROSS-RAIL TRANSITIONS ARE FORBIDDEN (a COD order never refunds via the
 *   gateway — cash reconciliation is manual, by design).
 */

export type PaymentMethod = 'RAZORPAY' | 'COD';
export type PaymentStatus =
    | 'PENDING' | 'PAID' | 'FAILED' | 'COD_PENDING' | 'COD_PAID'
    | 'REFUNDED' | 'PARTIALLY_REFUNDED' | 'REFUND_INITIATED';

const VALID_TRANSITIONS: ReadonlySet<string> = new Set([
    'RAZORPAY:PENDING:PAID',
    'RAZORPAY:PENDING:FAILED',
    'RAZORPAY:PAID:FAILED',
    'COD:COD_PENDING:COD_PAID',
    'COD:COD_PAID:COD_PENDING',
    // WO-D r228: refund lifecycles on the online rail only.
    'RAZORPAY:PAID:REFUND_INITIATED',
    'RAZORPAY:REFUND_INITIATED:REFUNDED',
    'RAZORPAY:REFUND_INITIATED:PARTIALLY_REFUNDED',
    'RAZORPAY:REFUND_INITIATED:PAID',
]);

export function isValidTransition(
    paymentMethod: PaymentMethod,
    fromStatus: PaymentStatus,
    toStatus: PaymentStatus
): boolean {
    if (fromStatus === toStatus) return true;
    return VALID_TRANSITIONS.has(`${paymentMethod}:${fromStatus}:${toStatus}`);
}

export function getValidTransitions(
    paymentMethod: PaymentMethod,
    fromStatus: PaymentStatus
): PaymentStatus[] {
    const allStatuses: PaymentStatus[] = [
        'PENDING', 'PAID', 'FAILED', 'COD_PENDING', 'COD_PAID',
        'REFUNDED', 'PARTIALLY_REFUNDED', 'REFUND_INITIATED',
    ];
    return allStatuses.filter(to => to !== fromStatus && isValidTransition(paymentMethod, fromStatus, to));
}

export function canUndoCodPaid(
    updatedAt: Date | string,
    now: Date = new Date()
): boolean {
    const updated = typeof updatedAt === 'string' ? new Date(updatedAt) : updatedAt;
    const elapsedMs = now.getTime() - updated.getTime();
    return elapsedMs <= 24 * 60 * 60 * 1000;
}

export function getPaymentStatusLabel(status: PaymentStatus): string {
    const labels: Record<PaymentStatus, string> = {
        'PENDING': 'Awaiting Online Payment',
        'PAID': 'Paid Online',
        'FAILED': 'Payment Failed',
        'COD_PENDING': 'Cash on Delivery (Pending)',
        'COD_PAID': 'Cash Collected',
        'REFUNDED': 'Refunded',
        'PARTIALLY_REFUNDED': 'Partially Refunded',
        'REFUND_INITIATED': 'Refund Being Processed',
    };
    return labels[status] || status;
}

export function getPaymentStatusColor(status: PaymentStatus): string {
    const colors: Record<PaymentStatus, string> = {
        'PENDING': 'text-amber-400 bg-amber-500/10 border-amber-500/20',
        'PAID': 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
        'FAILED': 'text-red-400 bg-red-500/10 border-red-500/20',
        'COD_PENDING': 'text-orange-400 bg-orange-500/10 border-orange-500/20',
        'COD_PAID': 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
        'REFUNDED': 'text-sky-400 bg-sky-500/10 border-sky-500/20',
        'PARTIALLY_REFUNDED': 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
        'REFUND_INITIATED': 'text-sky-400 bg-sky-500/10 border-sky-500/20',
    };
    return colors[status] || 'text-neutral-400 bg-neutral-500/10 border-neutral-500/20';
}
