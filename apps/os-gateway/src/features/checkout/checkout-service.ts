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

        // ── Step 2b: Apply coupon discount (sequential — depends on resolved price)
        if (coupon && serverComputedTotal >= (coupon.min_order_value || 0)) {
            let discountAmount = coupon.discount_type === 'percentage'
                ? serverComputedTotal * (coupon.discount_value / 100)
                : coupon.discount_value;
            serverComputedTotal = Math.max(0, serverComputedTotal - discountAmount);
            if (coupon.max_uses !== null) {
                const { data: updatedCoupon, error: updateError } = await getSupabaseServerAdmin()
                    .from('coupons')
                    .update({ current_uses: (coupon.current_uses || 0) + 1 })
                    .eq('id', coupon.id)
                    .lt('current_uses', coupon.max_uses)
                    .select('id');
                if (updateError || !updatedCoupon || updatedCoupon.length === 0) {
                    throw new Error("Coupon limit reached or conflict");
                }
            }
        }

        // ── Step 2: Sanity check (Log discrepancies)
        const parsedClientTotal = typeof clientTotal === "number" ? clientTotal : Number(clientTotal || 0);
        if (Math.abs(serverComputedTotal - parsedClientTotal) > 10) {
            console.warn(`[CheckoutService] Price discrepancy: Client ₹${parsedClientTotal}, Server ₹${serverComputedTotal}. IP: ${ip}`);
        }

        // ── Step 3: Payment Initialization
        const paymentOrder = await PaymentProvider.createOrder(serverComputedTotal + farmerTip);

        // ── Step 4: Persist Order (Atomic RPC)
        const orderId = await OrderPersister.persistOrder({
            customerName,
            customerPhone: cleanPhone,
            customerAddress,
            totalAmount: Math.round((serverComputedTotal + farmerTip) * 100) / 100,
            farmerTip,
            razorpayOrderId: paymentOrder.id,
            requestIp: ip,
            items: orderItemsValidated,
            clusterId: matchedCluster?.id || null
        });

        const receiptToken = generateReceiptToken(orderId);

        const finalResponse = {
            success: true,
            orderId: orderId,
            receiptToken: receiptToken,
            razorpayOrderId: paymentOrder.id,
            razorpayKeyId: paymentOrder.key,
            verifiedTotal: Math.round(serverComputedTotal * 100) / 100,
            farmerTip: farmerTip,
        };

        // ── Step 5: Cache for Idempotency
        if (idempotencyKey) {
            await OrderPersister.cacheResponse(idempotencyKey, finalResponse, 200);
        }

        return { response: finalResponse, status: 200 };
    }
}
