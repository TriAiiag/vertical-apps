import { PriceResolver } from "./price-resolver";
import { PaymentProvider } from "./payment-provider";
import { OrderPersister, CheckoutItem } from "./order-persister";
import { ClusterService } from "./cluster-service";
import { generateReceiptToken } from "@/lib/security/receipt-token";
import { getSupabaseServerAdmin } from "@/lib/supabase";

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
            idempotencyKey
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

        let { orderItemsValidated, serverComputedTotal } = priceResult;

        let reservationId: string | null = null;
        // ── Step 2b: Apply coupon discount (Saga Reservation)
        // Phase 0a: serverComputedTotal and coupon.min_order_value are both
        // integer paise; fixed-value coupon.discount_value is paise too
        // (see migration 20261001000000_paise_unification.sql).
        if (coupon && serverComputedTotal >= (coupon.min_order_value || 0)) {
            let discountAmount = coupon.discount_type === 'percentage'
                ? serverComputedTotal * (coupon.discount_value / 100)
                : coupon.discount_value;
            serverComputedTotal = Math.max(0, serverComputedTotal - discountAmount);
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
        if (Math.abs(serverComputedTotal - parsedClientTotal) > 1000) {
            console.warn(`[CheckoutService] Price discrepancy: Client ${parsedClientTotal}p, Server ${serverComputedTotal}p. IP: ${ip}`);
        }

        // ── Step 3: Payment Initialization (integer paise in and out)
        const paymentOrder = await PaymentProvider.createOrder(Math.round(serverComputedTotal + farmerTip));

        // ── Step 4: Persist Order (Atomic RPC)
        const orderId = await OrderPersister.persistOrder({
            customerName,
            customerPhone: cleanPhone,
            customerAddress,
            // Phase 0a: orders.total_amount is INTEGER PAISE (the refund,
            // release, digest and farmer-display consumers all read paise;
            // the historical 2-decimal rounding was the rupee-side artifact).
            totalAmount: Math.round(serverComputedTotal + farmerTip),
            farmerTip,
            razorpayOrderId: paymentOrder.id,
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

        const finalResponse = {
            success: true,
            orderId: orderId,
            receiptToken: receiptToken,
            razorpayOrderId: paymentOrder.id,
            razorpayKeyId: paymentOrder.key,
            verifiedTotal: Math.round(serverComputedTotal),
            farmerTip: farmerTip,
        };

        // ── Step 5: Cache for Idempotency
        if (idempotencyKey) {
            await OrderPersister.cacheResponse(idempotencyKey, finalResponse, 200);
        }

        return { response: finalResponse, status: 200 };
    }
}
