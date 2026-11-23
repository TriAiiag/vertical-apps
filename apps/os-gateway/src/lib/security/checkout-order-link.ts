import { issueOrderProof, type OrderProofPurpose } from './order-proof';

export function checkoutOrderLink(purpose: OrderProofPurpose, path: string, orderId: string, createdAt: string) {
    const token = issueOrderProof(purpose, orderId, createdAt);
    if (!token) return null;
    try {
        const site = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? '');
        if (site.protocol !== 'https:') return null;
        const url = new URL(path, site.origin);
        url.hash = new URLSearchParams({ proof: token }).toString();
        return url.toString();
    } catch {
        return null;
    }
}

export function checkoutReceiptLink(orderId: string, createdAt: string) {
    return checkoutOrderLink('receipt:', '/api/public/order-receipt', orderId, createdAt);
}
