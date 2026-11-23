import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { getCustomerOrderAccount, orderReadError, privateOrderResponse } from '@/lib/security/customer-order-account';
import { getClientIP } from '@/lib/security/ip-utils';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { requireCustomerSession } from '@/lib/security/route-guards';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    try {
        const session = await requireCustomerSession(req, true);
        if (session instanceof NextResponse) return privateOrderResponse(session);

        if (await checkRateLimit(getClientIP(req), 'order_track', 3, 60_000)) {
            return apiError('కొద్దిసేపటి తర్వాత మళ్లీ ప్రయత్నించండి. / Too many requests. Please try again.', 429);
        }

        const { client, user } = session;
        const account = await getCustomerOrderAccount(client, user.id);
        if (account instanceof NextResponse) return account;
        if (!account) return privateOrderResponse({ accountLinked: false, orders: [], count: 0 });

        const { data, error } = await client.from('orders')
            .select('id, status, payment_method, payment_status, total_amount, created_at')
            .eq('customer_id', account.id)
            .order('created_at', { ascending: false })
            .limit(5);
        if (error) return orderReadError('tracking lookup');

        const orders = data.map((order) => ({
            id: order.id,
            shortId: order.id.slice(-6).toUpperCase(),
            status: order.status,
            paymentMethod: order.payment_method,
            paymentStatus: order.payment_status,
            totalAmount: order.total_amount,
            createdAt: order.created_at,
        }));
        return privateOrderResponse({ accountLinked: true, orders, count: orders.length });
    } catch {
        return orderReadError('tracking request');
    }
}
