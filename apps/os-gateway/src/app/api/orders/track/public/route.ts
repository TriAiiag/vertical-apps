import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';

export async function GET(req: NextRequest) {
    const ip = getClientIP(req);
    if (await checkRateLimit(ip, 'track_public', 10, 60_000))
        return apiError('Too many requests.', 429);

    const digits = (req.nextUrl.searchParams.get('phone') ?? '').replace(/\D/g, '');
    if (digits.length < 10) return apiError('Valid phone required.', 400);
    const phone10 = digits.slice(-10);

    const supabase = getSupabaseServerAdmin();
    const { data: orders, error } = await supabase
        .from('orders')
        .select(`id, status, payment_status, created_at, total_amount,
                 order_items ( quantity, unit, products ( name, unit ) )`)
        .or(`customer_phone.eq.${phone10},customer_phone.eq.+91${phone10},customer_phone.eq.91${phone10}`)
        .order('created_at', { ascending: false })
        .limit(10);

    if (error) return apiError('Unable to fetch orders.', 500);

    return apiSuccess({
        orders: (orders || []).map((o: any) => ({
            id: o.id,
            shortId: o.id.slice(-6).toUpperCase(),
            status: o.status,
            paymentStatus: o.payment_status,
            createdAt: o.created_at,
            totalAmount: o.total_amount,
            items: (o.order_items || []).map((i: any) => ({
                name: i.products?.name ?? 'Item',
                quantity: i.quantity,
                unit: i.products?.unit ?? i.unit ?? 'kg',
            }))
        }))
    });
}
