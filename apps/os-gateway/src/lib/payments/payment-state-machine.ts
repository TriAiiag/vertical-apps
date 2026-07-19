/**
 * 🔧 FEATURE v9 #3: COD Payment State Machine
 *
 * Pure functions that validate payment_status transitions. Extracted as
 * pure functions (no Supabase, no React) so the L1 property test can
 * exercise them deterministically.
 *
 * STATE MACHINE:
 *   RAZORPAY rail: PENDING → PAID | FAILED; PAID → FAILED
 *   COD rail: COD_PENDING → COD_PAID; COD_PAID → COD_PENDING (within 24h)
 *   CROSS-RAIL TRANSITIONS ARE FORBIDDEN.
 */

export type PaymentMethod = 'RAZORPAY' | 'COD';
export type PaymentStatus =
    | 'PENDING' | 'PAID' | 'FAILED' | 'COD_PENDING' | 'COD_PAID';

const VALID_TRANSITIONS: ReadonlySet<string> = new Set([
    'RAZORPAY:PENDING:PAID',
    'RAZORPAY:PENDING:FAILED',
    'RAZORPAY:PAID:FAILED',
    'COD:COD_PENDING:COD_PAID',
    'COD:COD_PAID:COD_PENDING',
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
    const allStatuses: PaymentStatus[] = ['PENDING', 'PAID', 'FAILED', 'COD_PENDING', 'COD_PAID'];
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
    };
    return colors[status] || 'text-neutral-400 bg-neutral-500/10 border-neutral-500/20';
}
