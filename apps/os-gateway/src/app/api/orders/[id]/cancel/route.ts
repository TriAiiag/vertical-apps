import { NextResponse, NextRequest } from 'next/server';
import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireCustomerSession, getSupabaseServerClient } from '@/lib/security/route-guards';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { rpcWithPolicy } from '@/lib/resilience/policies';

export const POST = withErrorMonitoring(async (
    req: NextRequest,
    { params }: { params: { id: string } }
) => {
    try {
        const authResult = await requireCustomerSession(req);
        if (authResult instanceof NextResponse) return authResult;

        const supabaseUserClient = await getSupabaseServerClient();
        const { data: { user } } = await supabaseUserClient.auth.getUser();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        // Rate limit: max 5 cancel attempts per minute per user (not IP due to CGNAT)
        const isLimited = await checkRateLimit(user.id, 'order_cancel', 5, 60 * 1000);
        if (isLimited) {
            return NextResponse.json({ error: 'Rate limit exceeded. Please wait before retrying.' }, { status: 429 });
        }

        const orderId = params.id;
        const supabase = getSupabaseServerAdmin();

        // IDOR Check: orders has NO user_id column — ownership is
        // orders.customer_id -> customers.user_id. Selecting the phantom
        // 'user_id' column made PostgREST error out, so every cancel
        // attempt previously died with a 404.
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('customer_id, payment_status, razorpay_order_id, payment_method, total_amount')
            .eq('id', orderId)
            .single();

        if (orderError || !order) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }

        if (!order.customer_id) {
            // Customer row deleted (ON DELETE SET NULL): treat as not owned
            return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
        }

        const { data: owner, error: ownerError } = await supabase
            .from('customers')
            .select('user_id')
            .eq('id', order.customer_id)
            .single();

        if (ownerError || !owner || owner.user_id !== user.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
        }

        // STEP 1: Cancel order and restore stock via RPC
        // (the RPC re-asserts the status whitelist and ownership in-DB —
        // defense in depth against any future direct-RPC grant)
        const { data: rpcData, error: rpcError } = await rpcWithPolicy<any>('cancel_order_and_restore_stock', () =>
            supabase.rpc('cancel_order_and_restore_stock', {
                p_order_id: orderId
            })
        );

        if (rpcError || (rpcData && rpcData.success === false)) {
            console.error('[Cancel Order] RPC Failed:', rpcError || rpcData?.reason);
            const reason = rpcData?.reason || 'Failed to cancel order';
            const statusCode = reason === 'order_not_cancellable' ? 409 : 400;
            return NextResponse.json({ error: reason }, { status: statusCode });
        }

        // STEP 2: Queue refund if payment was captured (fail-loud: a missing
        // escrow_ledger table previously made this insert fail SILENTLY - the
        // customer was told success while the refund was never queued)
        if (order.payment_method === 'RAZORPAY' && order.payment_status === 'PAID') {
            const { error: refundQueueError } = await supabase.from('escrow_ledger').insert({
                order_id: orderId,
                type: 'ESCROW_REFUND',
                amount: order.total_amount,
                status: 'PENDING',
                metadata: { razorpay_order_id: order.razorpay_order_id }
            });
            if (refundQueueError) {
                console.error('[Cancel Order] Refund queue write failed (refund NOT queued):', refundQueueError);
                return NextResponse.json({
                    success: true,
                    refund_queued: false,
                    warning: 'Order cancelled and stock restored, but the refund could NOT be queued. Support must process this refund manually.'
                });
            }
            return NextResponse.json({ success: true, refund_queued: true });
        }


        return NextResponse.json({ success: true });
    } catch (e: any) {
        console.error('[Cancel Order] Error:', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}, { route: '/api/orders/[id]/cancel', method: 'POST' });
