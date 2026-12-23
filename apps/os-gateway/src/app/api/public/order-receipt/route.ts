import { NextRequest, NextResponse } from 'next/server';
import { RECEIPT_PROOF_COOKIE, verifyOrderProof } from '@/lib/security/order-proof';
import { ORDER_LINK_HEADERS, orderLinkLanding, orderLinkRecovery, postedOrderProof } from '@/lib/security/order-link-response';

export const dynamic = 'force-dynamic';

export function GET() {
    return orderLinkLanding();
}

export async function POST(request: NextRequest) {
    const token = await postedOrderProof(request).catch(() => null);
    const proof = verifyOrderProof(token, 'receipt:');
    if (!token || !proof) return orderLinkRecovery();

    const path = `/store/receipt/${proof.orderId}`;
    const response = new NextResponse(null, { status: 303, headers: { ...ORDER_LINK_HEADERS, Location: path } });
    response.cookies.set(RECEIPT_PROOF_COOKIE, token, {
        httpOnly: true, secure: true, sameSite: 'lax', path,
        maxAge: Math.min(600, proof.expiresAt - Math.floor(Date.now() / 1000)),
    });
    return response;
}
