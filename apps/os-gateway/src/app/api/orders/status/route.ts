import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { getCustomerOrderAccount, orderReadError, privateOrderResponse } from '@/lib/security/customer-order-account';
import { getClientIP } from '@/lib/security/ip-utils';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { requireCustomerSession } from '@/lib/security/route-guards';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    try {
        const session = await requireCustomerSession(req, true);
        if (session instanceof NextResponse) return privateOrderResponse(session);

        if (await checkRateLimit(getClientIP(req), 'order_status_lookup', 5, 60_000)) {
            return apiError('కొద్దిసేపటి తర్వాత మళ్లీ ప్రయత్నించండి. / Too many requests. Please try again.', 429);
        }

        const { client, user } = session;
        const account = await getCustomerOrderAccount(client, user.id);
        if (account instanceof NextResponse) return account;
        if (!account) return privateOrderResponse({ accountLinked: false, order: null, orders: [] });

        const orderQuery = () => client.from('orders')
            .select('id, status, total_amount, created_at')
            .eq('customer_id', account.id)
            .order('created_at', { ascending: false });

        const [active, history] = await Promise.all([
            orderQuery().neq('status', 'COMPLETED').limit(1).maybeSingle(),
            orderQuery().limit(20),
        ]);
        if (active.error || history.error) return orderReadError('history lookup');

        return privateOrderResponse({ accountLinked: true, order: active.data, orders: history.data });
    } catch {
        return orderReadError('status request');
    }
}

export async function GET() {
    return apiError('Use POST.', 405);
}
