import { createHmac, timingSafeEqual } from 'node:crypto';

export type OrderProofPurpose = 'receipt:' | 'track:';
export const ORDER_PROOF_TTL = { 'receipt:': 30 * 86_400, 'track:': 14 * 86_400 };
export const RECEIPT_PROOF_COOKIE = '__Secure-jayeone-receipt-proof';

const KEY_ID = /^[A-Za-z0-9_-]{1,48}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isOrderId(id: string) {
    return UUID.test(id);
}

function signingKey(keyId: string) {
    if (!KEY_ID.test(keyId)) return null;
    try {
        const keys = JSON.parse(process.env.ORDER_LINK_SIGNING_KEYS ?? '{}');
        if (!keys || !Object.prototype.hasOwnProperty.call(keys, keyId)) return null;
        const key = keys[keyId];
        return typeof key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(key) ? Buffer.from(key, 'base64url') : null;
    } catch {
        return null;
    }
}

function header(purpose: OrderProofPurpose, keyId: string, orderId: string, expiresAt: number) {
    return [1, keyId, orderId, expiresAt, purpose].join('.');
}

export function issueOrderProof(purpose: OrderProofPurpose, orderId: string, orderCreatedAt: string) {
    const keyId = process.env.ORDER_LINK_ACTIVE_KEY_ID ?? '';
    const key = signingKey(keyId);
    const createdAt = Math.floor(Date.parse(orderCreatedAt) / 1000);
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = createdAt + ORDER_PROOF_TTL[purpose];
    if (!key || !isOrderId(orderId) || !Number.isSafeInteger(createdAt) || createdAt > now || expiresAt <= now) return null;

    const claims = header(purpose, keyId, orderId, expiresAt);
    const signature = createHmac('sha256', key).update(claims).digest('base64url');
    return `${claims}.${signature}`;
}

export function verifyOrderProof(token: string | null | undefined, purpose: OrderProofPurpose) {
    if (!token || token.length > 180) return null;
    const [version, keyId, orderId, expiry, signedPurpose, signature, ...extra] = token.split('.');
    if (extra.length || version !== '1' || !keyId || !orderId || !isOrderId(orderId) ||
        !/^\d{1,12}$/.test(expiry ?? '') || signedPurpose !== purpose || !/^[A-Za-z0-9_-]{43}$/.test(signature ?? '')) return null;

    const key = signingKey(keyId);
    if (!key) return null;
    const expiresAt = Number(expiry);
    if (String(expiresAt) !== expiry) return null;
    const expected = createHmac('sha256', key).update(header(purpose, keyId, orderId, expiresAt)).digest();
    if (!timingSafeEqual(Buffer.from(signature, 'base64url'), expected)) return null;

    const now = Math.floor(Date.now() / 1000);
    return expiresAt > now && expiresAt - now <= ORDER_PROOF_TTL[purpose]
        ? { version: 1, keyId, orderId, expiresAt, purpose }
        : null;
}
