import { getSupabaseServerAdmin } from "@/lib/supabase";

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
    }): Promise<string> {
        const supabase = getSupabaseServerAdmin();
        
        const { data: orderId, error: rpcError } = await supabase.rpc('process_checkout', {
            p_customer_name: params.customerName.trim(),
            p_customer_phone: params.customerPhone,
            p_customer_address: params.customerAddress.trim(),
            p_total_amount: params.totalAmount,
            p_farmer_tip: params.farmerTip,
            p_razorpay_order_id: params.razorpayOrderId,
            p_request_ip: params.requestIp,
            p_items: params.items.map(i => ({
                product_id: i.product_id,
                quantity: i.quantity,
                price_locked: i.price_locked,
                name: i.name
            })),
            p_cluster_id: params.clusterId,
            p_referral_code: null
        });

        if (rpcError) {
            console.error("[OrderPersister] Atomic RPC Failed:", rpcError);
            const err = new Error(rpcError.message || "Checkout failed.");
            (err as any).code = (rpcError as any).code;
            (err as any).details = (rpcError as any).details;
            (err as any).hint = (rpcError as any).hint;
            throw err;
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
