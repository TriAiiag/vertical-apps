import { NextRequest } from 'next/server';
import { readGuestTimeline, renderGuestTimeline } from '@/lib/security/guest-order-tracking';
import { orderLinkLanding, orderLinkRecovery, postedOrderProof } from '@/lib/security/order-link-response';

export const dynamic = 'force-dynamic';

export function GET() {
    return orderLinkLanding();
}

export async function POST(request: NextRequest) {
    const token = await postedOrderProof(request).catch(() => null);
    const order = await readGuestTimeline(request, token);
    return order ? renderGuestTimeline(order) : orderLinkRecovery();
}
