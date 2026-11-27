import { NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { POST } from '@/app/api/orders/status/route';
import { GET } from '@/app/api/orders/track/route';
import { middleware } from '@/proxy';

jest.mock('next/headers', () => ({ cookies: jest.fn(async () => ({ get: jest.fn() })) }));
jest.mock('@supabase/ssr', () => ({ createServerClient: jest.fn() }));
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('@/lib/security/auth-utils', () => ({ getAuthenticatedUser: jest.fn() }));
jest.mock('@/lib/security/rate-limit', () => ({ checkRateLimit: jest.fn(async () => false) }));
jest.mock('@/lib/sentry/error-monitor', () => ({ withErrorMonitoring: (handler: unknown) => handler }));
const mockAdmin = jest.fn(() => { throw new Error('Unexpected privileged order read'); });
jest.mock('@/lib/supabase', () => ({ getSupabaseServerAdmin: () => mockAdmin() }));

const principal = { id: 'fixture-auth-uid' };
const otherCustomer = { id: 'fixture-other-customer', user_id: 'fixture-other-auth-uid', phone_number: '9000000001' };
const customer = { id: 'fixture-customer-row' };
const ownOrder = { id: 'fixture-own-order', customer_id: customer.id, total_amount: 31100, created_at: '2026-01-01', status: 'PENDING_HARVEST' };
const otherOrder = { ...ownOrder, id: 'fixture-other-order', customer_id: otherCustomer.id };
const unownedOrder = { ...ownOrder, id: 'fixture-unlinked-order', customer_id: null };
const legacyOrder = { ...ownOrder, id: 'fixture-legacy-order', customer_id: 'fixture-unlinked-customer' };

function client({
    user = principal as typeof principal | null,
    role = 'customer',
    linked = true,
    customerError = false,
    historyError = false,
    profileError = false,
} = {}) {
    return {
        auth: { getUser: jest.fn(async () => ({ data: { user }, error: null })) },
        from: jest.fn((table: string) => {
            let rows: Record<string, unknown>[];
            if (table === 'profiles') rows = [{ id: principal.id, role }];
            else if (table === 'customers') rows = [otherCustomer, { id: legacyOrder.customer_id, user_id: null }, ...(linked ? [{ ...customer, user_id: principal.id }] : [])];
            else if (table === 'orders') rows = [ownOrder, otherOrder, unownedOrder, legacyOrder];
            else throw new Error('Unexpected fixture table: ' + table);

            const error = (table === 'customers' && customerError) || (table === 'profiles' && profileError) ? { code: 'fixture-error' } : null;
            const query = {
                select: jest.fn(() => query),
                eq: jest.fn((key: string, value: unknown) => {
                    rows = rows.filter((row) => row[key] === value);
                    return query;
                }),
                neq: jest.fn(() => query),
                order: jest.fn(() => query),
                limit: jest.fn(() => query),
                single: jest.fn(async () => ({ data: rows[0] ?? null, error })),
                maybeSingle: jest.fn(async () => ({ data: rows[0] ?? null, error })),
                then: (resolve: (value: { data: Record<string, unknown>[]; error: typeof error }) => void) =>
                    resolve({ data: rows, error: table === 'orders' && historyError ? { code: 'fixture-error' } : error }),
            };
            return query;
        }),
    };
}

function request(handler: 'status' | 'track', token?: string, legacyPhone?: string) {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    return new NextRequest(`http://localhost/api/orders/${handler}`, handler === 'status' ? {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(legacyPhone ? { phone: legacyPhone } : {}),
    } : { headers });
}

beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createServerClient).mockReturnValue(client() as never);
    jest.mocked(createClient).mockReturnValue(client() as never);
});

it('serves the linked buyer history without sending a phone (cookie)', async () => {
    const res = await POST(request('status'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    const body = await res.json();
    expect(body.order.id).toBe(ownOrder.id);
    expect(body.orders.map((order: typeof ownOrder) => order.id)).toEqual([ownOrder.id]);
    expect(body.orders[0].total_amount).toBe(ownOrder.total_amount);
});

it('serves the linked buyer timeline using the same bearer client for role and orders', async () => {
    const cookie = client({ user: null });
    const bearer = client();
    jest.mocked(createServerClient).mockReturnValue(cookie as never);
    jest.mocked(createClient).mockReturnValue(bearer as never);
    const res = await GET(request('track', 'mock-auth-token'));
    expect(res.status).toBe(200);
    expect((await res.json()).orders.map((order: typeof ownOrder) => order.id)).toEqual([ownOrder.id]);
    expect(bearer.from.mock.calls.map(([table]) => table)).toEqual(['profiles', 'customers', 'orders']);
    expect(cookie.from).not.toHaveBeenCalled();
});

it('ignores legacy phone input and never calls a privileged reader', async () => {
    const res = await POST(request('status', undefined, otherCustomer.phone_number));
    expect((await res.json()).orders.map((order: typeof ownOrder) => order.id)).toEqual([ownOrder.id]);
    expect(mockAdmin).not.toHaveBeenCalled();
});

it.each([
    [{ user: null }, 401, []],
    [{ role: 'farmer' }, 403, ['profiles']],
    [{ linked: false }, 200, ['profiles', 'customers']],
    [{ customerError: true }, 500, ['profiles', 'customers']],
    [{ profileError: true }, 500, ['profiles']],
    [{ historyError: true }, 500, ['profiles', 'customers', 'orders', 'orders']],
] as const)('handles missing authority and query failures before returning private rows (%j)', async (fixture, status, tables) => {
    const authenticated = client(fixture);
    jest.mocked(createServerClient).mockReturnValue(authenticated as never);
    const res = await POST(request('status'));
    expect(res.status).toBe(status);
    const body = await res.json();
    if (status === 200) expect(body).toMatchObject({ accountLinked: false, order: null, orders: [] });
    else expect(body.orders).toBeUndefined();
    expect(authenticated.from.mock.calls.map(([table]) => table)).toEqual(tables);
    expect(mockAdmin).not.toHaveBeenCalled();
});

it('routes a Supabase cookie to only the exact protected entry points', async () => {
    for (const path of ['/api/orders/status', '/api/orders/track']) {
        const req = new NextRequest('http://localhost' + path);
        req.cookies.set('sb-fixture-auth-token.0', 'synthetic-cookie');
        expect((await middleware(req)).headers.get('x-middleware-next')).toBe('1');
    }
    const req = new NextRequest('http://localhost/api/orders/status/unrelated');
    req.cookies.set('sb-fixture-auth-token.0', 'synthetic-cookie');
    expect((await middleware(req)).status).toBe(401);
});
