import { renderToStaticMarkup } from 'react-dom/server';
import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { POST as openReceipt } from '@/app/api/public/order-receipt/route';
import ReceiptPage from '@/app/store/receipt/[id]/page';
import { issueOrderProof, ORDER_PROOF_TTL, RECEIPT_PROOF_COOKIE, verifyOrderProof } from '@/lib/security/order-proof';
import { checkoutReceiptLink } from '@/lib/security/checkout-order-link';
import { config, middleware } from '@/proxy';

const mockClient = jest.fn();
const mockAdmin = jest.fn();
const mockCookie = jest.fn();
const mockStaff = jest.fn();
jest.mock('next/headers', () => ({ cookies: async () => ({ get: mockCookie }) }));
jest.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_NOT_FOUND'); } }));
jest.mock('@/lib/security/route-guards', () => ({
    getSupabaseServerClient: () => mockClient(),
    verifyAdminSession: (value: string) => mockStaff(value),
}));
jest.mock('@/lib/supabase', () => ({ getSupabaseServerAdmin: () => mockAdmin() }));

const orderId = '10000000-0000-4000-8000-000000000001';
const now = Date.parse('2026-01-02T10:00:00Z');
const originalEnv = process.env;
const authId = '10000000-0000-4000-8000-000000000002';
const customerId = '10000000-0000-4000-8000-000000000003';
const order = { id: orderId, customer_id: customerId, total_amount: 12300, customers: { full_name: 'Ada Example' }, order_items: [] };

function database(ownerId: string | null, signedIn = true) {
    let ownerMatches = true;
    const query = {
        select: jest.fn(() => query),
        eq: jest.fn((key: string, value: string) => {
            if (key === 'customers.user_id') ownerMatches = value === ownerId;
            return query;
        }),
        single: jest.fn(async () => ({ data: order, error: null })),
        maybeSingle: jest.fn(async () => ({ data: ownerMatches ? order : null, error: null })),
    };
    const client = {
        auth: { getUser: async () => ({ data: { user: signedIn ? { id: authId } : null } }) },
        from: jest.fn(() => query),
    };
    return { client, query };
}

const page = (legacyToken?: string) => ReceiptPage({
    params: Promise.resolve({ id: orderId }),
    searchParams: Promise.resolve(legacyToken ? { token: legacyToken } : {}),
});

beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(now);
    process.env = { ...originalEnv, ORDER_LINK_SIGNING_KEYS: JSON.stringify({ test: randomBytes(32).toString('base64url') }), ORDER_LINK_ACTIVE_KEY_ID: 'test', NEXT_PUBLIC_SITE_URL: 'https://shop.example.invalid' };
    mockStaff.mockResolvedValue(false);
});

afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
});

test('renders a linked buyer receipt when auth UID and customer row ID differ', async () => {
    const own = database(authId);
    mockClient.mockResolvedValue(own.client);
    const result = await page();
    expect(renderToStaticMarkup(result)).toContain('Trust Receipt');
    expect(mockAdmin).not.toHaveBeenCalled();
});

test.each([null, 'unrelated-owner'])('rejects a missing or mismatched session owner (%s)', async owner => {
    const unowned = database(owner);
    mockClient.mockResolvedValue(unowned.client);
    expect(renderToStaticMarkup(await page())).toContain('Receipt unavailable.');
    expect(unowned.query.eq).toHaveBeenCalledWith('customers.user_id', authId);
    expect(mockAdmin).not.toHaveBeenCalled();
});

test('rejects a legacy link before any order read when signed out', async () => {
    const guest = database(null, false);
    mockClient.mockResolvedValue(guest.client);
    expect(renderToStaticMarkup(await page('00invalid00'))).toContain('Receipt unavailable.');
    expect(guest.client.from).not.toHaveBeenCalled();
    expect(mockAdmin).not.toHaveBeenCalled();
});
function submit(proof: string) {
    return openReceipt(new NextRequest('https://shop.example.invalid/api/public/order-receipt', {
        method: 'POST',
        headers: { Origin: 'https://shop.example.invalid', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ proof }),
    }));
}

test('redeems a checkout confirmation link into an exact-order, non-cacheable cookie', async () => {
    const url = new URL(checkoutReceiptLink(orderId, new Date(now).toISOString())!);
    expect(url.search).toBe('');
    const token = new URLSearchParams(url.hash.slice(1)).get('proof')!;
    const claims = verifyOrderProof(token, 'receipt:');
    expect(claims?.expiresAt).toBe(now / 1000 + ORDER_PROOF_TTL['receipt:']);
    const redeem = await submit(token);
    expect(redeem.status).toBe(303);
    expect(redeem.headers.get('location')).toBe('/store/receipt/' + orderId);
    expect(redeem.headers.get('cache-control')).toBe('private, no-store');
    expect(redeem.cookies.get(RECEIPT_PROOF_COOKIE)).toMatchObject({
        httpOnly: true, secure: true, path: '/store/receipt/' + orderId,
    });
    expect(mockAdmin).not.toHaveBeenCalled();

    const guestOrder = database(null);
    mockAdmin.mockReturnValue(guestOrder.client);
    mockCookie.mockImplementation((key: string) => key === RECEIPT_PROOF_COOKIE ? { value: token } : undefined);
    expect(renderToStaticMarkup(await page())).toContain('Trust Receipt');
    expect(guestOrder.query.eq).toHaveBeenCalledWith('id', orderId);
    expect(mockClient).not.toHaveBeenCalled();
});

test('accepts only an independently verified staff session for the staff read', async () => {
    const db = database(null);
    mockAdmin.mockReturnValue(db.client);
    mockCookie.mockImplementation((name: string) => name === 'jayeone_admin_session' ? { value: 'staff-fixture' } : undefined);
    mockStaff.mockResolvedValue(true);
    expect(renderToStaticMarkup(await page())).toContain('Trust Receipt');
    expect(mockStaff).toHaveBeenCalledWith('staff-fixture');
    expect(db.query.eq).toHaveBeenCalledWith('id', orderId);
    expect(mockClient).not.toHaveBeenCalled();
});

test('rejects unsupported, wrong-purpose, invalid-signature and expired proof with uniform recovery', async () => {
    const createdAt = new Date(now).toISOString();
    const token = issueOrderProof('receipt:', orderId, createdAt)!;
    const wrongPurpose = issueOrderProof('track:', orderId, createdAt)!;
    const parts = token.split('.');
    parts[5] = (parts[5][0] === 'a' ? 'b' : 'a') + parts[5].slice(1);
    const expired = issueOrderProof('receipt:', orderId, createdAt)!;
    const fallback = await submit('');
    const fallbackBody = await fallback.text();
    for (const invalid of [wrongPurpose, parts.join('.'), 'legacy-format']) {
        const rejected = await submit(invalid);
        expect(rejected.status).toBe(fallback.status);
        expect(await rejected.text()).toBe(fallbackBody);
    }
    jest.mocked(Date.now).mockReturnValue(now + ORDER_PROOF_TTL['receipt:'] * 1000);
    const rejected = await submit(expired);
    expect(rejected.status).toBe(404);
    expect(await rejected.text()).toBe(fallbackBody);
    expect(mockAdmin).not.toHaveBeenCalled();
});

test('staff signing configuration alone cannot enable guest receipt proof', async () => {
    delete process.env.ORDER_LINK_SIGNING_KEYS;
    process.env.ADMIN_SESSION_SECRET = 'test-only-admin-signing-key';
    expect(issueOrderProof('receipt:', orderId, new Date(now).toISOString())).toBeNull();
});

test('applies private response headers on the printable receipt path', async () => {
    expect(config.matcher).toContain('/store/receipt/:path*');
    const res = await middleware(new NextRequest('https://shop.example.invalid/store/receipt/' + orderId));
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
});

test('rejects redemption submissions from a different origin', async () => {
    const res = await openReceipt(new NextRequest('https://shop.example.invalid/api/public/order-receipt', {
        method: 'POST',
        headers: { Origin: 'https://elsewhere.example.invalid', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ proof: issueOrderProof('receipt:', orderId, new Date(now).toISOString())! }),
    }));
    expect(res.status).toBe(404);
    expect(res.cookies.has(RECEIPT_PROOF_COOKIE)).toBe(false);
    expect(mockAdmin).not.toHaveBeenCalled();
});
