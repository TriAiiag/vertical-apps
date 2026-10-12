import { PriceResolver } from "./price-resolver";
import { PaymentProvider } from "./payment-provider";
import { OrderPersister, CheckoutItem } from "./order-persister";
import { ClusterService } from "./cluster-service";
import { generateReceiptToken } from "@/lib/security/receipt-token";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { Money } from "@/lib/finance/money";
import { paiseSchema, paiseFromDbSchema } from "@/lib/finance/schemas";
import type { Paise } from "@/lib/finance/types";

export interface RawCheckoutItem {
    id?: string | null;
    name: string;
    quantity: number;
    teamPrice?: number;
    individualPrice?: number;
}

export class CheckoutService {
    static async processCheckout(params: {
        items: RawCheckoutItem[];
        farmerTip: number;
        customerName: string;
        customerPhone: string;
        customerAddress: string;
        matchedCluster?: { id: string } | null;
        isApplyingTeamPrice: boolean;
        clientTotal: number;
        ip: string;
        idempotencyKey?: string | null;
        couponCode?: string | null;
        // r128 (C1): 'RAZORPAY' (mobile prepay) | 'COD' (web Pay-on-Harvest)
        paymentMethod?: 'RAZORPAY' | 'COD';
    }) {
        const {
            items,
            farmerTip,
            customerName,
            customerPhone,
            customerAddress,
            matchedCluster,
            isApplyingTeamPrice,
            clientTotal,
            ip,
            idempotencyKey,
            paymentMethod
        } = params;
        
        if (typeof farmerTip !== 'number' || farmerTip < 0) {
            throw new Error("Invalid tip amount");
        }

        const cleanPhone = customerPhone.replace(/\s+/g, '');

        // 🛡️ WAVE 6: Idempotency Check
        if (idempotencyKey) {
            const cached = await OrderPersister.getCachedResponse(idempotencyKey);
            if (cached?.error) {
                const err = new Error("Idempotency check unavailable — please retry");
                (err as any).statusCode = 503;
                (err as any).isRetryable = true;
                throw err;
            }
            if (cached) return cached;
        }

        // ── Parallel Step 0+1+2: Run independent checks concurrently
        const couponFetch = params.couponCode
            ? getSupabaseServerAdmin()
                .from('coupons')
                .select('*')
                .eq('code', params.couponCode.toUpperCase())
                .eq('is_active', true)
                .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
                .single()
            : Promise.resolve({ data: null });

        const [clusterValid, priceResult, { data: coupon }] = await Promise.all([
            matchedCluster?.id
                ? ClusterService.verifyMembership(matchedCluster.id, customerPhone)
                : Promise.resolve(true),
            PriceResolver.resolvePrices(items, isApplyingTeamPrice),
            couponFetch,
        ]);

        if (matchedCluster?.id && !clusterValid) {
            throw new Error("Cluster membership verification failed.");
        }

        const { orderItemsValidated } = priceResult;
        // Phase 0b (#74 F1): pin the resolver output to the Paise contract
        // at the boundary — float or negative totals fail LOUD here instead
        // of silently flowing into charges.
        let serverTotal: Paise = paiseSchema.parse(priceResult.serverComputedTotal);

        let reservationId: string | null = null;
        // ── Step 2b: Apply coupon discount (Saga Reservation)
        // Phase 0a: serverTotal and coupon.min_order_value are both
        // integer paise; fixed-value coupon.discount_value is paise too
        // (see migration 20261001000000_paise_unification.sql).
        if (coupon && serverTotal >= (coupon.min_order_value || 0)) {
            // Phase 0b: discount arithmetic through the Money primitive.
            // Percentage discounts round to nearest paise AT THE DISCOUNT
            // (Money.multiply) instead of carrying a float intermediate and
            // rounding the grand total at the end — max delta 1p in
            // half-paise edge cases, disclosed in the PR. A negative or
            // non-finite discount_value now fails loud (Money.multiply guard)
            // instead of clamping garbage; a fixed coupon with a corrupt
            // (non-paise) value fails loud at paiseFromDbSchema.
            let discountAmount: Paise = coupon.discount_type === 'percentage'
                ? Money.multiply(serverTotal, (coupon.discount_value || 0) / 100)
                : paiseFromDbSchema.parse(coupon.discount_value);
            // Clamp BEFORE subtract — Money.subtract throws on negative
            // results, preserving the historical Math.max(0, ...) clamp for
            // over-100% coupons (misconfigured data must not 500 checkout).
            if (discountAmount > serverTotal) discountAmount = serverTotal;
            serverTotal = Money.subtract(serverTotal, discountAmount);
            if (coupon.max_uses !== null) {
                const supabaseAdmin = getSupabaseServerAdmin();
                const { count } = await supabaseAdmin
                    .from('coupon_reservations')
                    .select('*', { count: 'exact', head: true })
                    .eq('coupon_id', coupon.id)
                    .neq('status', 'expired');

                if (count !== null && count >= coupon.max_uses) {
                     throw new Error("Coupon limit reached (including pending reservations)");
                }

                const { data: resData, error: resError } = await supabaseAdmin
                    .from('coupon_reservations')
                    .insert({ coupon_id: coupon.id, status: 'reserved' })
                    .select('id')
                    .single();

                if (resError || !resData) {
                    throw new Error("Failed to reserve coupon");
                }
                reservationId = resData.id;
            }
        }

        // ── Step 2: Sanity check (Log discrepancies)
        // Phase 0a: both sides of this comparison are integer paise now —
        // the client sends totalAmount in paise (cart prices flow from
        // price_per_unit). Tolerance 1000p = ₹10, matching the old rupee-side intent.
        const parsedClientTotal = typeof clientTotal === "number" ? clientTotal : Number(clientTotal || 0);
        if (Math.abs(serverTotal - parsedClientTotal) > 1000) {
            console.warn(`[CheckoutService] Price discrepancy: Client ${parsedClientTotal}p, Server ${serverTotal}p. IP: ${ip}`);
        }

        // ── Step 3: Payment Initialization (integer paise in and out)
        // Phase 0b: grand total assembled through Money.add — a float tip
        // (contract violation; the route zod already guarantees int 0..5000p)
        // fails loud instead of being silently rounded.
        const grandTotal = Money.add(serverTotal, paiseSchema.parse(farmerTip));

        // r128 (C1 fix): the web storefront is Pay-on-Harvest (COD) - no
        // Razorpay order is created and none is needed (p_razorpay_order_id
        // is nullable; expire_unpaid_orders only sweeps RAZORPAY/PENDING, so
        // COD orders are cron-safe by design). The mobile app sends
        // paymentMethod:'RAZORPAY' for prepay and receives razorpayOrderId/key.
        const resolvedPaymentMethod = paymentMethod ?? 'COD';
        const paymentOrder = resolvedPaymentMethod === 'RAZORPAY'
            ? await PaymentProvider.createOrder(grandTotal)
            : null;

        // ── Step 4: Persist Order (Atomic RPC)
        const orderId = await OrderPersister.persistOrder({
            customerName,
            customerPhone: cleanPhone,
            customerAddress,
            // Phase 0a: orders.total_amount is INTEGER PAISE (the refund,
            // release, digest and farmer-display consumers all read paise;
            // the historical 2-decimal rounding was the rupee-side artifact).
            totalAmount: grandTotal,
            farmerTip,
            razorpayOrderId: paymentOrder?.id ?? null,
            paymentMethod: resolvedPaymentMethod,
            requestIp: ip,
            items: orderItemsValidated,
            clusterId: matchedCluster?.id || null,
            // 🔐 Round 10 (F3): engage the DB-level double-submit guard.
            // orders.idempotency_key UNIQUE + the RPC's replay branch were dead
            // because the key never reached the persister (P1 double-charge window).
            idempotencyKey: idempotencyKey ?? null,
            couponCode: params.couponCode ?? null
        });

        if (reservationId) {
            await getSupabaseServerAdmin()
                .from('orders')
                .update({ coupon_reservation_id: reservationId })
                .eq('id', orderId);
        }

        const receiptToken = generateReceiptToken(orderId);

        const finalResponse: Record<string, unknown> = {
            success: true,
            orderId: orderId,
            receiptToken: receiptToken,
            paymentMethod: resolvedPaymentMethod,
            verifiedTotal: serverTotal,
            farmerTip: farmerTip,
        };
        if (paymentOrder) {
            finalResponse.razorpayOrderId = paymentOrder.id;
            finalResponse.razorpayKeyId = paymentOrder.key;
        }

        // ── Step 5: Cache for Idempotency
        if (idempotencyKey) {
            await OrderPersister.cacheResponse(idempotencyKey, finalResponse, 200);
        }

        return { response: finalResponse, status: 200 };
    }
}
