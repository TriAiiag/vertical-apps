import { NotificationSender } from '@/lib/services/notification-sender';
import { sendWhatsAppMessage } from '@/lib/integrations/whatsapp';
import { verifyOrderProof } from '@/lib/security/order-proof';
import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { GET as publicTrack } from '@/app/api/public/orders/track/route';
import { GET as olderTrack } from '@/app/api/orders/track/public/route';
import { GET as trackingLanding, POST as openTracking } from '@/app/api/public/order-tracking/route';
import { checkoutOrderLink } from '@/lib/security/checkout-order-link';
import { issueOrderProof, ORDER_PROOF_TTL } from '@/lib/security/order-proof';

jest.mock('@/lib/integrations/whatsapp', () => ({ sendWhatsAppMessage: jest.fn(async () => true) }));
jest.mock('@/lib/integrations/fcm-admin', () => ({ isFcmConfigured: () => false }));
const mockAdmin = jest.fn();
const mockRate = jest.fn();
jest.mock('@/lib/supabase', () => ({ getSupabaseServerAdmin: () => mockAdmin() }));
jest.mock('@/lib/security/rate-limit', () => ({ checkRateLimit: () => mockRate() }));

const orderId = '20000000-0000-4000-8000-000000000001';
const wrongId = '20000000-0000-4000-8000-000000000002';
const now = Date.parse('2026-01-02T10:00:00Z');
const createdAt = new Date(now).toISOString();
const originalEnv = process.env;

function trackRequest(path: string, proof?: string) {
    return new NextRequest('https://shop.example.invalid' + path, {
        headers: proof ? { Authorization: 'OrderLink ' + proof } : undefined,
    });
}

function fixtureDb(found = true) {
    const query = {
        select: jest.fn(() => query),
        eq: jest.fn((_key: string, _value: string) => query),
        maybeSingle: jest.fn(async () => ({ data: found ? { id: orderId, status: 'PENDING_HARVEST', created_at: createdAt } : null, error: null })),
    };
    mockAdmin.mockReturnValue({ from: jest.fn(() => query) });
    return query;
}

beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(sendWhatsAppMessage).mockResolvedValue(true);
    mockRate.mockResolvedValue(false);
    jest.spyOn(Date, 'now').mockReturnValue(now);
    process.env = { ...originalEnv, ORDER_LINK_SIGNING_KEYS: JSON.stringify({ test: randomBytes(32).toString('base64url') }), ORDER_LINK_ACTIVE_KEY_ID: 'test' };
});
afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
});

test('serves exact COD timeline with valid proof and no phone', async () => {
    const query = fixtureDb();
    const proof = issueOrderProof('track:', orderId, createdAt)!;
    for (const [handler, path] of [[publicTrack, '/api/public/orders/track'], [olderTrack, '/api/orders/track/public']] as const) {
        const res = await handler(trackRequest(path, proof));
        expect(res.status).toBe(200);
        expect(res.headers.get('cache-control')).toBe('private, no-store');
        expect(await res.json()).toEqual({ success: true, order: { reference: '000001', status: 'PENDING_HARVEST', createdAt } });
    }
    expect(query.eq).toHaveBeenCalledWith('id', orderId);
    expect(query.eq).toHaveBeenCalledWith('payment_method', 'COD');
    expect(query.select).toHaveBeenCalledWith('id, status, created_at');
});

test('uniform recovery before lookup even when the limiter would allow the request', async () => {
    const proof = issueOrderProof('track:', orderId, createdAt)!;
    const badSignature = proof.split('.');
    badSignature[5] = (badSignature[5][0] === 'a' ? 'b' : 'a') + badSignature[5].slice(1);
    const receipt = issueOrderProof('receipt:', orderId, createdAt)!;
    const ordinary = await publicTrack(trackRequest('/api/public/orders/track'));
    expect(ordinary.status).toBe(404);
    const expected = await ordinary.text();
    for (const token of [undefined, badSignature.join('.'), receipt, proof.replace(orderId, wrongId)]) {
        const res = await olderTrack(trackRequest('/api/orders/track/public?phone=9000000000', token));
        expect(res.status).toBe(404);
        expect(await res.text()).toBe(expected);
    }
    jest.mocked(Date.now).mockReturnValue(now + ORDER_PROOF_TTL['track:'] * 1000);
    expect(await (await publicTrack(trackRequest('/api/public/orders/track', proof))).text()).toBe(expected);
    expect(mockRate).not.toHaveBeenCalled();
    expect(mockAdmin).not.toHaveBeenCalled();
});

test('missing order after a verified credential returns the same recovery response', async () => {
    fixtureDb(false);
    const noProof = await publicTrack(trackRequest('/api/public/orders/track'));
    const noRow = await publicTrack(trackRequest('/api/public/orders/track', issueOrderProof('track:', orderId, createdAt)!));
    expect(await noRow.text()).toBe(await noProof.text());
    expect(noRow.status).toBe(noProof.status);
});

test('legacy browser URLs go to recovery without relaying the phone value', async () => {
    const request = new NextRequest('https://shop.example.invalid/api/orders/track/public?phone=9000000000', {
        headers: { Accept: 'text/html' },
    });
    const res = await olderTrack(request);
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/track');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(mockAdmin).not.toHaveBeenCalled();
});

test('opens a checkout confirmation in the isolated guest timeline', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://shop.example.invalid';
    const link = new URL(checkoutOrderLink('track:', '/api/public/order-tracking', orderId, createdAt)!);
    expect(link.search).toBe('');
    const token = new URLSearchParams(link.hash.slice(1)).get('proof')!;
    const landing = trackingLanding();
    expect(landing.headers.get('referrer-policy')).toBe('no-referrer');
    expect(landing.headers.get('content-security-policy')).toContain("form-action 'self'");
    expect(await landing.text()).toContain("get('proof')");
    expect(mockAdmin).not.toHaveBeenCalled();

    const query = fixtureDb();
    const response = await openTracking(new NextRequest(link.origin + link.pathname, {
        method: 'POST',
        headers: { Origin: link.origin, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ proof: token }),
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const body = await response.text();
    expect(body).toContain('Preparing harvest');
    expect(body.includes(token)).toBe(false);
    expect(query.eq).toHaveBeenCalledWith('id', orderId);
});

test('gives the existing guest confirmation a separately scoped tracking link', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://shop.example.invalid';
    const query = fixtureDb();
    const recipient = '9000000000';
    const oldLink = process.env.NEXT_PUBLIC_SITE_URL + '/track/' + orderId;
    await NotificationSender.orderConfirmed({
        customerPhone: recipient, customerUserId: null, farmerUserIds: [],
        shortId: '000001', orderId, itemsSummary: 'Synthetic fixture', totalAmount: 100,
        siteUrl: process.env.NEXT_PUBLIC_SITE_URL, privateLinks: true, whatsappText: 'ఆర్డర్ ట్రాకింగ్ (Track): ' + oldLink,
    });
    expect(query.eq).toHaveBeenCalledWith('customer_phone', recipient);
    expect(query.eq).toHaveBeenCalledWith('payment_method', 'COD');
    const message = jest.mocked(sendWhatsAppMessage).mock.calls[0][0];
    expect(message.sensitive).toBe(true);
    const link = new URL(message.text!.split(' (Track): ')[1]);
    expect(link.pathname).toBe('/api/public/order-tracking');
    const proof = new URLSearchParams(link.hash.slice(1)).get('proof');
    expect(verifyOrderProof(proof, 'track:')?.orderId).toBe(orderId);
    expect(verifyOrderProof(proof, 'receipt:')).toBeNull();
});
