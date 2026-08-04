import { getSupabaseServerAdmin } from "@/lib/supabase";
import { sendWhatsAppMessage } from "@/lib/integrations/whatsapp";

export interface CheckoutItem {
    product_id: string | null;
    quantity: number;
    price_locked: number;
    name: string;
}

export class OrderPersister {
    static async persistOrder(params: {
        customerName: string;
        customerPhone: string;
        customerAddress: string;
        totalAmount: number;
        farmerTip: number;
        razorpayOrderId: string;
        requestIp: string;
        items: CheckoutItem[];
        clusterId: string | null;
        paymentMethod?: 'RAZORPAY' | 'COD';
        idempotencyKey?: string | null;
        couponCode?: string | null;
    }): Promise<string> {
        const supabase = getSupabaseServerAdmin();
        const paymentMethod = params.paymentMethod || 'RAZORPAY';
        const paymentStatus = paymentMethod === 'COD' ? 'COD_PENDING' : 'PENDING';

        const { data: orderId, error: rpcError } = await supabase.rpc('process_checkout', {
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

        if (rpcError) {
            console.error("[OrderPersister] Atomic RPC Failed:", rpcError);
            const err = new Error(rpcError.message || "Checkout failed.");
            (err as any).code = (rpcError as any).code;
            (err as any).details = (rpcError as any).details;
            (err as any).hint = (rpcError as any).hint;
            throw err;
        }

        const shortId = orderId.slice(-6).toUpperCase();
        await sendWhatsAppMessage({
            to: params.customerPhone,
            text: `✅ Order #${shortId} confirmed!\n\n` +
                  `Items: ${params.items.map(i => `${i.name} ×${i.quantity}`).join(', ')}\n` +
                  `Total: ₹${params.totalAmount}\n` +
                  `Track: ${process.env.NEXT_PUBLIC_SITE_URL}/track/${orderId}`
        }).catch(err => console.error('[WhatsApp] Order confirm failed:', err));

        const LARGE_ORDER_ALERT_RS = 5000;
        if (params.totalAmount >= LARGE_ORDER_ALERT_RS && process.env.RESEND_API_KEY) {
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
                    text: `A large order was just placed.\nAmount: Rs. ${params.totalAmount}\nCustomer: ${params.customerName}\nPhone: ${params.customerPhone}`
                })
            }).catch(err => console.error('[Resend] Alert failed:', err));
        }

        return orderId;
    }

    static async getCachedResponse(idempotencyKey: string): Promise<any | null> {
        const supabase = getSupabaseServerAdmin();
        const { data: cached } = await supabase
            .from('checkout_idempotency')
            .select('*')
            .eq('key', idempotencyKey)
            .single();
        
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
