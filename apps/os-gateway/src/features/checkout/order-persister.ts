import { getSupabaseServerAdmin } from "@/lib/supabase";
import { getSupabaseServerClient } from "@/lib/security/route-guards";
import { isFcmConfigured } from "@/lib/integrations/fcm-admin";
import { NotificationSender } from "@/lib/services/notification-sender";

export interface CheckoutItem {
    product_id: string | null;
    quantity: number;
    price_locked: number;
    name: string;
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
        // r128 (C1): null for COD (Pay-on-Harvest) orders - the SQL RPC
        // parameter p_razorpay_order_id is TEXT DEFAULT NULL.
        razorpayOrderId: string | null;
        requestIp: string;
        items: CheckoutItem[];
        clusterId: string | null;
        paymentMethod?: 'RAZORPAY' | 'COD';
        idempotencyKey?: string | null;
        couponCode?: string | null;
    }): Promise<string> {
        // r128: default fail-safe is COD (no orphan Razorpay order) - the
        // service always passes paymentMethod explicitly; this default only
        // fires for a future caller that forgets it.
        const paymentMethod = params.paymentMethod ?? 'COD';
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

        // 🔐 Notification routing: re-read server-stored order for authenticated users
        let customerPhone = params.customerPhone;
        let customerName = params.customerName;
        if (user && orderId) {
            try {
                const supabaseAdmin = getSupabaseServerAdmin();
                const { data: order, error: orderReadErr } = await supabaseAdmin
                    .from('orders')
                    .select('customer_phone, customer_name')
                    .eq('id', orderId)
                    .single();
                if (!orderReadErr && order) {
                    if (order.customer_phone) customerPhone = order.customer_phone;
                    if (order.customer_name) customerName = order.customer_name;
                }
            } catch (readErr) {
                console.warn('[OrderPersister] Order re-read threw (non-fatal for notifications):', readErr);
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

        const whatsappText = `✅ Order #${shortId} confirmed!\n\n` +
              `Items: ${params.items.map(i => `${i.name} ×${i.quantity}`).join(', ')}\n` +
              `Total: ₹${(params.totalAmount / 100).toFixed(2)}\n` +
              `Track: ${process.env.NEXT_PUBLIC_SITE_URL}/track/${orderId}`;

        await NotificationSender.orderConfirmed({
            customerPhone,
            customerUserId: user ? user.id : null,
            farmerUserIds,
            shortId,
            itemsSummary: params.items.map(i => `${i.name} ×${i.quantity}`).join(', '),
            totalAmount: params.totalAmount,
            orderId,
            siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? '',
            whatsappText,
        }).catch(err => console.error('[NotificationSender] orderConfirmed failed:', err));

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
