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
            .select('user_id, payment_status, razorpay_order_id, payment_method, total_amount')
            .eq('id', orderId)
            .single();

        if (orderError || !order) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }

        if (order.user_id !== user.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
        }

        // STEP 1: Cancel order and restore stock via RPC
        const { data: rpcData, error: rpcError } = await supabase.rpc('cancel_order_and_restore_stock', {
            p_order_id: orderId
        });

        if (rpcError || (rpcData && rpcData.success === false)) {
            console.error('[Cancel Order] RPC Failed:', rpcError || rpcData?.reason);
            return NextResponse.json({ error: rpcData?.reason || 'Failed to cancel order' }, { status: 400 });
        }

        // STEP 2: Queue refund if payment was captured
        if (order.payment_method === 'RAZORPAY' && order.payment_status === 'PAID') {
            await supabase.from('escrow_ledger').insert({
                order_id: orderId,
                type: 'ESCROW_REFUND',
                amount: order.total_amount,
                status: 'PENDING',
                metadata: { razorpay_order_id: order.razorpay_order_id }
            });
        }


        return NextResponse.json({ success: true });
    } catch (e: any) {
        console.error('[Cancel Order] Error:', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
