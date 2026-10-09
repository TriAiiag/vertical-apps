import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { NextRequest } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { parseAndValidateJson, z } from '@/lib/security/validation';
import { headers } from 'next/headers';
import { rpcWithPolicy } from '@/lib/resilience/policies';
import { apiSuccess, apiError } from '@/lib/api-utils';

const paymentVerifySchema = z.object({
    razorpay_order_id:   z.string().min(1),
    razorpay_payment_id: z.string().min(1),
    razorpay_signature:  z.string().min(1),
}).strict();

function isAllowedOrigin(origin: string, host: string | null): boolean {
    try {
        const originUrl = new URL(origin);
        if (host && originUrl.host === host) return true;

        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
        const allowedOrigins = [
            siteUrl,
            process.env.NODE_ENV !== "production" ? "http://localhost:3000" : null,
            process.env.NODE_ENV !== "production" ? "http://localhost:5173" : null,
        ].filter((v): v is string => Boolean(v));

        return allowedOrigins.some((allowed) => {
            try {
                return new URL(allowed).origin === originUrl.origin;
            } catch {
                return false;
            }
        });
    } catch {
        return false;
    }
}

export const POST = withErrorMonitoring(async (req: NextRequest) => {
    try {
        const head = await headers();
        const origin = head.get('origin');
        const host = head.get('host');

        // 1. CSRF / Origin check (hardened to match checkout)
        if (!origin || !isAllowedOrigin(origin, host)) {
            if (process.env.NODE_ENV === 'production') {
                return apiError('Cross-site request blocked.', 403);
            }
        }

        // 2. Validate payload
        const validation = await parseAndValidateJson(req, paymentVerifySchema);
        if ('response' in validation) return validation.response;

        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = validation.data;

        // 3. Cryptographic HMAC verification (Razorpay docs: sha256(order_id + "|" + payment_id))
        const secret = process.env.RAZORPAY_KEY_SECRET;
        if (!secret) {
            console.error('[PaymentVerify] RAZORPAY_KEY_SECRET is not configured.');
            return apiError('Payment gateway misconfigured.', 503);
        }

        const expectedSignature = createHmac('sha256', secret)
            .update(`${razorpay_order_id}|${razorpay_payment_id}`)
            .digest('hex');

        // Use timing-safe comparison to prevent timing attacks
        const sigBuf      = Buffer.from(razorpay_signature,  'hex');
        const expectedBuf = Buffer.from(expectedSignature, 'hex');
        const isValid = sigBuf.length === expectedBuf.length &&
                        timingSafeEqual(sigBuf, expectedBuf);

        if (!isValid) {
            console.warn(`[PaymentVerify] HMAC mismatch for order ${razorpay_order_id}`);
            return apiError('Payment signature invalid.', 400);
        }

        // 4. Find the order by Razorpay order ID
        const supabase = getSupabaseServerAdmin();
        const { data: order, error: fetchError } = await supabase
            .from('orders')
            // R2 (#89): coupon_reservation_id is now selected — migration
            // 20261009000000 repairs the live drift (the r89 P2 omission was
            // necessary while 20260807000000 was unapplied; both the column
            // and coupon_reservations now exist on live).
            .select('id, status, payment_status, coupon_reservation_id')
            .eq('razorpay_order_id', razorpay_order_id)
            .single();

        if (fetchError || !order) {
            return apiError('Order not found.', 404);
        }

        // Guard: never resurrect a cancelled/expired order. The optimistic lock
        // below only guards payment_status - a CANCELLED order with
        // payment_status PENDING would otherwise flip back to PENDING_HARVEST.
        if (order.status === 'CANCELLED') {
            return apiError('Order was cancelled or expired.', 409);
        }

        // 5. Idempotency: if already paid, return success (handles duplicate callbacks)
        if (order.payment_status === 'PAID') {
            return apiSuccess({ orderId: order.id, already_verified: true });
        }

        // 6. Transition order: AWAITING_PAYMENT → PENDING_HARVEST
        const { data: updated, error: updateError } = await supabase
            .from('orders')
            .update({
                payment_status:      'PAID',
                status:              'PENDING_HARVEST',
                razorpay_payment_id: razorpay_payment_id,
            })
            .eq('id', order.id)
            .eq('payment_status', 'PENDING') // Optimistic lock — prevents double-update
            .select('id');

        if (updateError || !updated || updated.length === 0) {
            console.error('[PaymentVerify] Order update failed or order not PENDING:', updateError);
            return apiError('Failed to confirm order. Order may have expired or already been processed.', 409);
        }

        // SAGA MOVE 2 (R2, #89): commit the coupon reservation atomically via
        // the shared commit_coupon_for_order RPC — reserved→used +
        // coupons.current_uses+1 in ONE transaction. The previous inline
        // block was (a) dead code (the select omitted coupon_reservation_id)
        // and (b) a lost-update race on current_uses (read-modify-write).
        // The same RPC serves the webhook's captured branch, so both race
        // outcomes commit exactly once.
        const { error: couponCommitError } = await rpcWithPolicy(
            'commit_coupon_for_order',
            () => supabase.rpc('commit_coupon_for_order', {
                p_order_id: order.id,
            })
        );
        if (couponCommitError) {
            // Non-fatal: the reservation stays 'reserved' → expires after
            // 30 min → capacity freed. The order transition already won.
            console.error('[PaymentVerify] commit_coupon_for_order failed:', couponCommitError.message);
        }

        return apiSuccess({ orderId: order.id });

    } catch (err: any) {
        console.error('[PaymentVerify] Unexpected error:', err);
        return apiError('Internal error.');
    }
}, { route: '//api/orders/payment-verify', method: 'POST' });
