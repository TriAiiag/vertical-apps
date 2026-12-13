import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkoutReceiptLink } from "@/lib/security/checkout-order-link";
import { getSupabaseServerClient } from "@/lib/security/route-guards";
import { isFcmConfigured } from "@/lib/integrations/fcm-admin";
import { NotificationSender } from "@/lib/services/notification-sender";
import { formatMeasureQuantity } from "@jayeone/shared-logic";

export interface CheckoutItem {
    product_id: string | null;
    quantity: number;
    price_locked: number;
    name: string;
    /** NN-23 (r195): canonical unit ('kg' | 'bunch' | 'piece' | ...) — used
     * for the Telugu measure-word in the customer's money message. */
    unit?: string;
}

/**
 * OrderPersister
 * --------------
 * Wraps the atomic `process_checkout` and `process_guest_checkout` Postgres RPCs.
 * 
 * After the S-4 IDOR fix (migration 20260825000001):
 * - For authenticated users: `process_checkout` derives customer identity from
 *   `auth.uid()` inside the database — it no longer accepts customer name/phone/address
 *   from caller args, preventing IDOR impersonation.
 * - For guest COD users (the storefront's documented "Pay on Harvest" flow):
 *   `process_guest_checkout` is called via the service-role admin client with
 *   the verified customer parameters.
 */
export class OrderPersister {
    static async persistOrder(params: {
        customerName: string;
        customerPhone: string;
        customerAddress: string;
        totalAmount: number;
        farmerTip: number;
        // r128 (C1 fix, issue #103): NULL on the COD rail — no Razorpay
        // gateway order exists for "Pay on Harvest" (p_razorpay_order_id is
        // nullable in both checkout RPCs).
        razorpayOrderId: string | null;
        requestIp: string;
        items: CheckoutItem[];
        clusterId: string | null;
        paymentMethod?: 'RAZORPAY' | 'COD';
        idempotencyKey?: string | null;
        couponCode?: string | null;
    }): Promise<string> {
        const paymentMethod = params.paymentMethod || 'RAZORPAY';
        const paymentStatus = paymentMethod === 'COD' ? 'COD_PENDING' : 'PENDING';

        const supabaseUser = await getSupabaseServerClient();
        const { data: { user } } = await supabaseUser.auth.getUser();

        let orderId: string | null = null;
        let rpcError: any = null;

        if (user) {
            // 🔐 S-4 IDOR FIX: Authenticated user path — process_checkout derives
            // customer identity from auth.uid() + OTP-verified phone claim in JWT.
            const result = await supabaseUser.rpc('process_checkout', {
                p_total_amount: params.totalAmount,
                p_farmer_tip: params.farmerTip,
                p_razorpay_order_id: params.razorpayOrderId,
                p_request_ip: params.requestIp,
                p_cluster_id: params.clusterId,
                p_payment_method: paymentMethod,
                p_payment_status: paymentStatus,
                p_idempotency_key: params.idempotencyKey ?? null,
                p_discount_code: params.couponCode ?? null,
                p_items: params.items.map(i => ({
                    product_id: i.product_id,
                    quantity: i.quantity,
                    price_locked: i.price_locked,
                    name: i.name
                }))
            });
            orderId = result.data;
            rpcError = result.error;
        } else {
            // 🔐 GUEST COD PATH: process_guest_checkout for unauthenticated storefront shoppers
            const supabaseAdmin = getSupabaseServerAdmin();
            const result = await supabaseAdmin.rpc('process_guest_checkout', {
                p_customer_name: params.customerName.trim(),
                p_customer_phone: params.customerPhone,
                p_customer_address: params.customerAddress.trim(),
                p_total_amount: params.totalAmount,
                p_farmer_tip: params.farmerTip,
                p_razorpay_order_id: params.razorpayOrderId,
                p_request_ip: params.requestIp,
                p_cluster_id: params.clusterId,
                p_payment_method: paymentMethod,
                p_payment_status: paymentStatus,
                p_idempotency_key: params.idempotencyKey ?? null,
                p_discount_code: params.couponCode ?? null,
                p_items: params.items.map(i => ({
                    product_id: i.product_id,
                    quantity: i.quantity,
                    price_locked: i.price_locked,
                    name: i.name
                }))
            });
            orderId = result.data;
            rpcError = result.error;
        }

        if (rpcError || !orderId) {
            console.error("[OrderPersister] Atomic RPC Failed:", rpcError);
            const err = new Error(rpcError?.message || "Checkout failed.");
            (err as any).code = rpcError?.code;
            (err as any).details = rpcError?.details;
            (err as any).hint = rpcError?.hint;
            throw err;
        }

        // Bind private links to the saved order's destination and creation time.
        let customerPhone = params.customerPhone;
        let customerName = params.customerName;
        let receiptLink: string | null = null;
        if (user || paymentMethod === 'COD') {
            try {
                const supabaseAdmin = getSupabaseServerAdmin();
                const { data: order, error: orderReadErr } = await supabaseAdmin
                    .from('orders')
                    .select('customer_phone, customer_name, created_at, payment_method')
                    .eq('id', orderId)
                    .single();
                if (!orderReadErr && order) {
                    if (order.customer_phone) customerPhone = order.customer_phone;
                    if (order.customer_name) customerName = order.customer_name;
                    if (!user && order.customer_phone && order.payment_method === 'COD') {
                        receiptLink = checkoutReceiptLink(orderId, order.created_at);
                    }
                }
            } catch {
                console.warn('[OrderPersister] Order re-read failed for notifications');
            }
        }

        const shortId = orderId.slice(-6).toUpperCase();

        // M-5 (issue #51): unified sender — WhatsApp bedrock (identical text
        // to the pre-M-5 behavior, ALWAYS attempted) + FCM overlay for
        // registered recipients (customer when authenticated, each farmer
        // whose products are in the order). Guests: WhatsApp only (NEW-1).
        let farmerUserIds: string[] = [];
        const productIds = params.items
            .map(i => i.product_id)
            .filter((id): id is string => Boolean(id));
        // F-M3 (M-5b): skip the farmer lookup entirely when FCM is
        // unconfigured — same zero-wasted-query discipline as the escrow
        // path (pre-gate-0 this saves one DB round-trip per checkout).
        if (productIds.length > 0 && isFcmConfigured()) {
            try {
                const { data: farmerRows } = await getSupabaseServerAdmin()
                    .from('products')
                    .select('farmer_id, farmers!inner(user_id)')
                    .in('id', productIds);
                farmerUserIds = [...new Set(
                    (farmerRows ?? [])
                        .map((r: any) => r.farmers?.user_id)
                        .filter((uid: string | null | undefined): uid is string => Boolean(uid))
                )] as string[];
            } catch (farmerLookupErr) {
                console.warn('[OrderPersister] farmer user lookup failed (non-fatal):', farmerLookupErr);
            }
        }

        const itemsSummaryTelugu = params.items
            .map(i => `${i.name} (${formatMeasureQuantity(i.quantity, i.unit || 'kg')})`)
            .join(', ');

        const whatsappText = `✅ మీ ఆర్డర్ #${shortId} నిర్ధారించబడింది! (Order #${shortId} confirmed!)\n\n` +
              `వస్తువులు (Items): ${itemsSummaryTelugu}\n` +
              `మొత్తం (Total): ₹${(params.totalAmount / 100).toFixed(2)}\n` +
              `ఆర్డర్ ట్రాకింగ్ (Track): ${process.env.NEXT_PUBLIC_SITE_URL}/track/${orderId}` +
              (receiptLink ? `\nరసీదు (Receipt): ${receiptLink}` : '');

        await NotificationSender.orderConfirmed({
            customerPhone,
            customerUserId: user ? user.id : null,
            farmerUserIds,
            shortId,
            itemsSummary: itemsSummaryTelugu,
            totalAmount: params.totalAmount,
            orderId,
            siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? '',
            whatsappText,
            privateLinks: Boolean(receiptLink),
        }).catch(() => console.error('[NotificationSender] Order confirmation failed'));

        const LARGE_ORDER_ALERT_PAISE = 500000;
        if (params.totalAmount >= LARGE_ORDER_ALERT_PAISE && process.env.RESEND_API_KEY) {
            fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    from: 'orders@jayeon.farm',
                    to: 'operations@jayeon.farm',
                    subject: `High Value Order Alert: ${shortId}`,
                    text: `A large order was just placed.\nAmount: Rs. ${(params.totalAmount / 100).toFixed(2)}\nCustomer: ${customerName}\nPhone: ${customerPhone}`
                })
            }).catch(err => console.error('[Resend] Alert failed:', err));
        }

        return orderId;
    }

    static async getCachedResponse(idempotencyKey: string): Promise<any | null> {
        const supabase = getSupabaseServerAdmin();
        const { data: cached, error } = await supabase
            .from('checkout_idempotency')
            .select('*')
            .eq('key', idempotencyKey)
            .single();

        if (error) {
            if (error.code === 'PGRST116' || error.code === 'PGRST100') {
                return null;
            }
            console.error("[OrderPersister] getCachedResponse DB error:", {
                key: idempotencyKey,
                code: error.code,
                message: error.message,
            });
            return { response: null, status: 503, error: true };
        }
        
        return cached ? { response: cached.response_body, status: cached.status_code } : null;
    }

    static async cacheResponse(idempotencyKey: string, response: any, status: number) {
        const supabase = getSupabaseServerAdmin();
        await supabase.from('checkout_idempotency').insert({
            key: idempotencyKey,
            response_body: response,
            status_code: status
        });
    }
}
