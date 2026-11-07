import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { NextRequest } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { parseAndValidateJson, z } from '@/lib/security/validation';
import { headers } from 'next/headers';
import { rpcWithPolicy } from '@/lib/resilience/policies';
import { fireWithPolicy, razorpayPolicy } from '@/lib/resilience/policies';
import Razorpay from 'razorpay';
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
            // WO-F14 F-6: the coupon reservation is committed inside
            // capture_razorpay_payment now — the route no longer needs
            // coupon_reservation_id for a second, best-effort call.
            .select('id, status, payment_status')
            .eq('razorpay_order_id', razorpay_order_id)
            .single();

        if (fetchError || !order) {
            return apiError('Order not found.', 404);
        }

        // Guard: never resurrect a cancelled/expired order. The capture RPC
        // below re-checks under the row lock — this fast-fail keeps the
        // client-facing 409 without touching the database.
        if (order.status === 'CANCELLED') {
            return apiError('Order was cancelled or expired.', 409);
        }

        // 5. SERVER-TO-SERVER amount verification (WO-F14 review round 6, GPT
        // P1/P2 — closes NF-4): the HMAC above proves the client handled this
        // payment; it does NOT prove that the amount, currency or order
        // association are what the gateway actually captured. Fetch the
        // payment from Razorpay and hand the authoritative captured amount to
        // the RPC, whose underpayment guard (T21d) then runs on this rail too.
        // Every failure mode here fails CLOSED: the order stays PENDING and
        // the signed webhook redelivery remains the reconciliation lane.
        const keyId = process.env.RAZORPAY_KEY_ID;
        const keySecret = process.env.RAZORPAY_KEY_SECRET;
        if (!keyId || !keySecret) {
            console.error('[PaymentVerify] RAZORPAY_KEY_ID/SECRET not configured — cannot verify the captured amount server-side.');
            return apiError('Payment gateway misconfigured.', 503);
        }

        type GatewayPayment = {
            id: string;
            amount: number;
            currency: string;
            order_id: string | null;
            status: string;
        };
        let gatewayPayment: GatewayPayment;
        try {
            const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
            gatewayPayment = await fireWithPolicy(razorpayPolicy, () =>
                razorpay.payments.fetch(razorpay_payment_id)
            ) as unknown as GatewayPayment;
        } catch (err: any) {
            console.error('[PaymentVerify] Razorpay payment fetch failed:', err?.message || err);
            return apiError('Payment could not be verified with the gateway. The confirmation webhook will reconcile.', 502);
        }

        if (!gatewayPayment ||
            typeof gatewayPayment.amount !== 'number' ||
            !Number.isInteger(gatewayPayment.amount) ||
            gatewayPayment.amount <= 0) {
            console.error('[PaymentVerify] Razorpay returned a malformed payment entity for', razorpay_payment_id);
            return apiError('Payment could not be verified with the gateway.', 502);
        }
        if (gatewayPayment.order_id !== razorpay_order_id) {
            console.warn(`[PaymentVerify] Payment ${razorpay_payment_id} belongs to gateway order ${gatewayPayment.order_id}, not ${razorpay_order_id} — cross-order replay refused.`);
            return apiError('Payment does not belong to this order.', 400);
        }
        if (gatewayPayment.currency !== 'INR') {
            console.warn(`[PaymentVerify] Unexpected currency ${gatewayPayment.currency} for payment ${razorpay_payment_id}`);
            return apiError('Unexpected payment currency.', 400);
        }
        if (gatewayPayment.status !== 'captured') {
            console.warn(`[PaymentVerify] Payment ${razorpay_payment_id} status is '${gatewayPayment.status}', not captured — refusing to mark PAID.`);
            return apiError('Payment is not captured yet. The confirmation webhook will reconcile.', 409);
        }

        // 5+6. ATOMIC capture (WO-F14 F-6, chair review round 3): the guarded
        // PENDING -> PAID flip, the razorpay_payment_id write AND the coupon-
        // reservation commit run in ONE database transaction
        // (capture_razorpay_payment). The previous two-step sequence marked
        // the order PAID first and treated a coupon-commit failure as
        // non-fatal — but a linked reservation does NOT free capacity at
        // expiry, so a failed commit stranded a paid order with an uncounted
        // coupon use. Fail CLOSED now: any capture failure leaves the order
        // PENDING (no partial state); Razorpay's webhook redelivery retries
        // the whole capture, and an already-PAID order replays through the
        // same RPC's reconciliation path (outcome 'already_paid' retries or
        // verifies the coupon leg — the duplicate path no longer skips it).
        const { data: captureResult, error: captureError } = await rpcWithPolicy<any>(
            'capture_razorpay_payment',
            () => supabase.rpc('capture_razorpay_payment', {
                p_order_id: order.id,
                p_razorpay_payment_id: razorpay_payment_id,
                // NF-4 closed (review round 6): the RPC's underpayment
                // guard now runs against the gateway-authoritative amount.
                p_captured_amount: gatewayPayment.amount,
            })
        );

        if (captureError || captureResult?.success === false) {
            const reason = captureError?.message || captureResult?.reason || 'capture failed';
            console.error('[PaymentVerify] atomic capture failed:', reason);
            // Transport/RPC failure (order untouched) -> 500 so the client
            // retries and the webhook redelivery reconciles. Domain refusal
            // (state changed concurrently / not capturable) -> 409.
            return apiError(
                'Failed to confirm order. Order may have expired or already been processed.',
                captureError ? 500 : 409
            );
        }

        return apiSuccess({
            orderId: order.id,
            already_verified: captureResult?.outcome === 'already_paid',
        });

    } catch (err: any) {
        console.error('[PaymentVerify] Unexpected error:', err);
        return apiError('Internal error.');
    }
}, { route: '//api/orders/payment-verify', method: 'POST' });
