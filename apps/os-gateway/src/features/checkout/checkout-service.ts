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
        clientTotal: number;
        ip: string;
        idempotencyKey?: string | null;
        couponCode?: string | null;
        // r128 (C1 fix, issue #103): the payment rail. Absent = 'RAZORPAY'
        // (unchanged for every existing caller); the web storefront sends
        // 'COD' for its documented "Pay on Harvest" flow.
        paymentMethod?: 'RAZORPAY' | 'COD';
    }) {
        const {
            items,
            farmerTip,
            customerName,
            customerPhone,
            customerAddress,
            matchedCluster,
            clientTotal,
            ip,
            idempotencyKey
        } = params;

        // r128 (C1 fix): resolve the payment rail once — absent = RAZORPAY.
        const paymentMethod = params.paymentMethod ?? 'RAZORPAY';
        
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
            PriceResolver.resolvePrices(items),
            couponFetch,
        ]);

        // N-3 (r225f, issue #103): cluster_members is read by
        // verifyMembership but written by nothing in the tree — a hard
        // failure here would 400 every matched-cluster checkout against
        // an unpopulated table. Informational only until a membership
        // writer ships; the discount this gate protected is dead (G-9).
        if (matchedCluster?.id && !clusterValid) {
            console.warn(`[CheckoutService] Cluster membership not found for ${cleanPhone} in cluster ${matchedCluster.id} — proceeding without cluster gating (N-3: table unpopulated).`);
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
            // instead of carrying a float intermediate and rounding the
            // grand total at the end — max delta 1p in half-paise edge
            // cases, disclosed in the PR. A negative or non-finite
            // discount_value fails loud (Money.percentageDiscount guard)
            // instead of clamping garbage; a fixed coupon with a corrupt
            // (non-paise) value fails loud at paiseFromDbSchema.
            //
            // F-3 (adversarial review): the percentage branch must multiply
            // INTEGER paise by the INTEGER percentage FIRST, then divide by
            // 100 — exactly the SQL re-derivation ROUND(subtotal * value /
            // 100) in NUMERIC. The previous form, Money.multiply(serverTotal,
            // value/100), multiplied by an inexact float64 percentage
            // (0.35 is stored as 0.34999999999999997779...) and rounded DOWN
            // at exact half-paise edges — e.g. 35% of 350p computed as 122p
            // while the database derives 123p — so a legitimate checkout
            // failed the PRICE_MISMATCH cross-check. Integer-first keeps
            // every intermediate exact (the product is an integer; exact
            // .5 quotients are dyadic in float64 and Math.round halves-up
            // like NUMERIC ROUND for positive values).
            //
            // r257 (GPT r256 residual 2): FRACTIONAL percentages need full
            // decimal exactness, not just integer-first ordering — 1.15% of
            // 3000p is 34.5p exactly, but float64 stores 1.15 below its
            // decimal value, so Math.round(3000 * 1.15 / 100) produced 34p
            // while NUMERIC derives 35p and the RPC refused the checkout.
            // Money.percentageDiscount parses the rate's shortest
            // round-trip decimal string into BigInt numerator/denominator
            // and divides with NUMERIC-identical half-up rounding, so the
            // gateway and the SQL re-derivation agree on every realistic
            // coupon rate (integer or fractional).
            let discountAmount: Paise = coupon.discount_type === 'percentage'
                ? Money.percentageDiscount(serverTotal, coupon.discount_value || 0)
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
                    .eq('status', 'reserved')
                    // A linked order retains its capacity claim until payment,
                    // cancellation or expiry transitions the reservation state.
                    .or(`order_id.not.is.null,expires_at.gt.${new Date().toISOString()}`);

                const committedUses = Number(coupon.current_uses ?? 0);
                if (count !== null && committedUses + count >= coupon.max_uses) {
                     throw new Error("Coupon limit reached (including committed uses and pending reservations)");
                }

                const { data: resData, error: resError } = await supabaseAdmin
                    .from('coupon_reservations')
                    .insert({ coupon_id: coupon.id, status: 'reserved' })
                    .select('id')
                    .single();

                if (resError || !resData) {
                    if (resError?.message?.includes('COUPON_USAGE_LIMIT_REACHED')) {
                        throw new Error("Coupon limit reached (another checkout reserved the final use)");
                    }
                    if (resError?.message?.includes('COUPON_NOT_AVAILABLE')) {
                        throw new Error("Coupon is no longer available");
                    }
                    console.error('[CheckoutService] Coupon reservation failed:', resError);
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

        // r128 (C1 fix, issue #103): the COD rail ("Pay on Harvest") must NOT
        // create a Razorpay gateway order. A COD order paired with a live
        // gateway order is an orphan charge target the web storefront can
        // never complete, and the 30-minute expire_unpaid_orders sweep
        // (RAZORPAY + PENDING) would later cancel it as abandoned.
        // p_razorpay_order_id is nullable in both checkout RPCs, and
        // payment-verify / the webhook can never match a NULL gateway id —
        // the two rails cannot cross.
        const paymentOrder = paymentMethod === 'COD'
            ? { id: null as string | null, amount: grandTotal, currency: 'INR' as const, key: null as string | null }
            : await PaymentProvider.createOrder(grandTotal);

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
            razorpayOrderId: paymentOrder.id,
            paymentMethod,
            requestIp: ip,
            items: orderItemsValidated,
            clusterId: matchedCluster?.id || null,
            // 🔐 Round 10 (F3): engage the DB-level double-submit guard.
            // orders.idempotency_key UNIQUE + the RPC's replay branch were dead
            // because the key never reached the persister (P1 double-charge window).
            idempotencyKey: idempotencyKey ?? null,
            couponCode: params.couponCode ?? null,
            couponReservationId: reservationId
        });

        const receiptToken = generateReceiptToken(orderId);

        const finalResponse = {
            success: true,
            orderId: orderId,
            receiptToken: receiptToken,
            razorpayOrderId: paymentOrder.id,
            razorpayKeyId: paymentOrder.key,
            verifiedTotal: serverTotal,
            farmerTip: farmerTip,
        };

        // ── Step 5: Cache for Idempotency
        if (idempotencyKey) {
            await OrderPersister.cacheResponse(idempotencyKey, finalResponse, 200);
        }

        return { response: finalResponse, status: 200 };
    }
}
