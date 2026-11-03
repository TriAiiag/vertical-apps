/**
 * Payment & checkout contract — client-side mirror (r133, issue #103).
 *
 * AUTHORITATIVE SOURCE OF TRUTH: the os-gateway checkout route's zod schema
 * (apps/os-gateway/src/app/api/orders/checkout/route.ts). This module
 * mirrors that contract as TypeScript types + display labels so every
 * client (web storefront, customer SPA, farmer app) compiles against the
 * same shape. When the gateway schema changes, update this file in the
 * same PR — the drift example called out in r130 (admin dashboard
 * re-defining order-status labels) is exactly what this layer prevents.
 *
 * Money convention (Phase 0a): ALL amounts are INTEGER PAISE (Rs 1 = 100).
 */

export enum PaymentMethod {
    RAZORPAY = 'RAZORPAY',
    COD = 'COD',
}

/**
 * Order payment lifecycle — mirrors the DB CHECK constraint
 * (20260730000000_init_schema, vocabulary extended by
 * 20261103000000_wo_d_partially_refunded_state):
 *   COD_PENDING -> COD_PAID        (pay-on-harvest cash rail)
 *   PENDING     -> PAID | FAILED   (Razorpay online rail)
 *   PAID        -> REFUND_INITIATED -> REFUNDED (admin refund flow)
 *   PAID        -> REFUND_INITIATED -> PARTIALLY_REFUNDED (single partial
 *                 refund — terminal under the one-refund-per-order contract;
 *                 further adjustments ride the dispute flow; WO-D r228)
 * CANCELLED is an order status (OrderStatus), not a payment status.
 */
export enum PaymentStatus {
    PENDING = 'PENDING',
    PAID = 'PAID',
    FAILED = 'FAILED',
    REFUNDED = 'REFUNDED',
    REFUND_INITIATED = 'REFUND_INITIATED',
    COD_PENDING = 'COD_PENDING',
    COD_PAID = 'COD_PAID',
    PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
    [PaymentMethod.RAZORPAY]: 'Pay Online (UPI / Card / Netbanking)',
    [PaymentMethod.COD]: 'Pay on Harvest (Cash on Delivery)',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
    [PaymentStatus.PENDING]: 'Payment Pending',
    [PaymentStatus.PAID]: 'Paid Online',
    [PaymentStatus.FAILED]: 'Payment Failed',
    [PaymentStatus.REFUNDED]: 'Refunded',
    [PaymentStatus.REFUND_INITIATED]: 'Refund Being Processed',
    [PaymentStatus.COD_PENDING]: 'Pay on Harvest',
    [PaymentStatus.COD_PAID]: 'Cash Collected',
    [PaymentStatus.PARTIALLY_REFUNDED]: 'Partially Refunded',
};

/**
 * Mirror of checkoutItemSchema (gateway checkout route).
 * quantity: positive dyadic quarter multiples allowed (multipleOf(0.25), e.g. 0.25, 0.5, 0.75, 1.0)
 * for weight-based produce (kg).
 */
export interface CheckoutItemPayload {
    id?: string | null;
    name: string;
    quantity: number;
    teamPrice?: number;
    individualPrice?: number;
}

/**
 * Mirror of checkoutPayloadSchema (gateway checkout route).
 * totalAmount and farmerTip are INTEGER PAISE. paymentMethod is optional —
 * absent means RAZORPAY (the gateway default for legacy callers).
 */
export interface CheckoutRequestPayload {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    items: CheckoutItemPayload[];
    totalAmount: number;
    matchedCluster?: { id: string } | null;
    isApplyingTeamPrice?: boolean;
    farmerTip?: number;
    couponCode?: string;
    paymentMethod?: PaymentMethod;
}
