import { NextResponse, NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireCustomerSession, getSupabaseServerClient } from '@/lib/security/route-guards';

export async function POST(
    req: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const authResult = await requireCustomerSession(req);
        if (authResult instanceof NextResponse) return authResult;

        const supabaseUserClient = await getSupabaseServerClient();
        const { data: { user } } = await supabaseUserClient.auth.getUser();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const orderId = params.id;
        const supabase = getSupabaseServerAdmin();

        // IDOR Check: Ensure order belongs to this authenticated user
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('user_id, payment_status, razorpay_order_id, payment_method')
            .eq('id', orderId)
            .single();

        if (orderError || !order) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }

        if (order.user_id !== user.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
        }

        // STEP 1: Attempt Razorpay Refund FIRST (before touching inventory)
        // This ensures we never restore stock when a refund fails.
        if (order.payment_method === 'RAZORPAY' && order.payment_status === 'PAID') {
            try {
                const razorpayModule = await import('razorpay');
                const Razorpay = razorpayModule.default || razorpayModule;
                const razorpay = new Razorpay({
                    key_id: process.env.RAZORPAY_KEY_ID || 'mock_key',
                    key_secret: process.env.RAZORPAY_KEY_SECRET || 'mock_secret'
                });

                const payments = await razorpay.orders.fetchPayments(order.razorpay_order_id);
                const successfulPayment = payments.items.find((p: any) => p.status === 'captured');

                if (successfulPayment) {
                    await razorpay.payments.refund(successfulPayment.id, {
                        speed: "optimum"
                    });
                }
            } catch (refundError) {
                // Refund failed — DO NOT touch inventory. Return error cleanly.
                console.error('[Cancel Order] Refund Failed — inventory NOT touched:', refundError);
                return NextResponse.json({ error: 'Refund failed, order not cancelled' }, { status: 500 });
            }
        }

        // STEP 2: Only call cancel RPC AFTER successful refund (or if no refund needed)
        // Now it is safe to restore inventory.
        const { data: rpcData, error: rpcError } = await supabase.rpc('cancel_order_and_restore_stock', {
            p_order_id: orderId
        });

        if (rpcError || (rpcData && rpcData.success === false)) {
            console.error('[Cancel Order] RPC Failed:', rpcError || rpcData.reason);
            return NextResponse.json({ error: rpcData?.reason || 'Failed to cancel order' }, { status: 400 });
        }

        return NextResponse.json({ success: true });
    } catch (e: any) {
        console.error('[Cancel Order] Error:', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
