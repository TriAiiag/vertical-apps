import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { getClientIP } from '@/lib/security/ip-utils';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { ORDER_LINK_HEADERS, ORDER_LINK_RECOVERY } from '@/lib/security/order-link-response';
import { verifyOrderProof } from '@/lib/security/order-proof';

const STATUS_LABELS = {
    PENDING_HARVEST: 'పంట కోతకు సిద్ధమవుతోంది / Preparing harvest',
    IN_VERIFICATION: 'తనిఖీ జరుగుతోంది / Verification in progress',
    HARVESTED: 'పంట కోత పూర్తయింది / Harvested',
    OUT_FOR_DELIVERY: 'డెలివరీకి బయలుదేరింది / Out for delivery',
    COMPLETED: 'డెలివరీ పూర్తయింది / Delivered',
    CANCELLED: 'రద్దు చేయబడింది / Cancelled',
} as const;

export async function readGuestTimeline(request: NextRequest, token: string | null) {
    const proof = verifyOrderProof(token, 'track:');
    if (!proof) return null;

    try {
        if (await checkRateLimit(getClientIP(request), 'guest_order_track', 10, 60_000)) return null;

        const { data: row, error } = await getSupabaseServerAdmin().from('orders')
            .select('id, status, created_at')
            .eq('id', proof.orderId)
            .eq('payment_method', 'COD')
            .maybeSingle();
        if (error || !row || row.id !== proof.orderId) return null;

        const created = new Date(row.created_at);
        if (!Number.isFinite(created.getTime())) return null;
        const status: keyof typeof STATUS_LABELS | 'UNKNOWN' =
            Object.prototype.hasOwnProperty.call(STATUS_LABELS, row.status) ? row.status : 'UNKNOWN';
        return { reference: proof.orderId.slice(-6).toUpperCase(), status, createdAt: created.toISOString() };
    } catch {
        return null;
    }
}

export async function getGuestTimeline(request: NextRequest) {
    const authorization = request.headers.get('authorization') ?? '';
    const token = authorization.startsWith('OrderLink ') ? authorization.slice('OrderLink '.length) : null;
    const order = await readGuestTimeline(request, token);
    if (!order) {
        if (request.headers.get('accept')?.includes('text/html')) {
            return new NextResponse(null, { status: 303, headers: { ...ORDER_LINK_HEADERS, Location: '/track' } });
        }
        return NextResponse.json({ success: false, error: ORDER_LINK_RECOVERY, recoveryPath: '/track' }, {
            status: 404, headers: ORDER_LINK_HEADERS,
        });
    }
    return NextResponse.json({ success: true, order }, { headers: ORDER_LINK_HEADERS });
}

export function renderGuestTimeline(order: NonNullable<Awaited<ReturnType<typeof readGuestTimeline>>>) {
    const label = order.status === 'UNKNOWN' ? 'స్థితి ఇంకా లభ్యం కాలేదు / Status unavailable' : STATUS_LABELS[order.status];
    const time = new Intl.DateTimeFormat('te-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(order.createdAt));
    return new NextResponse(
        '<!doctype html><html lang="te"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Order tracking</title>' +
        `<main><h1>ఆర్డర్ స్థితి / Order status</h1><p>#${order.reference}</p><p>${label}</p><time datetime="${order.createdAt}">${time}</time>` +
        '<p><a href="/store">దుకాణానికి వెళ్లండి / Back to the store</a></p></main></html>',
        { headers: {
            ...ORDER_LINK_HEADERS, 'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        } },
    );
}
