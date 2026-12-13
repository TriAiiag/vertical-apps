import { NextRequest } from 'next/server';
import { GET } from '@/app/api/farmer/orders/route';

jest.mock('@/lib/security/rate-limit', () => ({ checkRateLimit: jest.fn(async () => false) }));
jest.mock('@/lib/security/with-auth', () => ({
    withFarmerAuth: (handler: (session: { userId: string }, req: NextRequest) => Promise<Response>) =>
        (req: NextRequest) => handler({ userId: 'fixture-auth-uid' }, req),
}));
jest.mock('@/lib/supabase', () => ({ getSupabaseServerAdmin: () => ({ from: mockFrom }) }));

const farmerId = 'fixture-farmer-row';
const orderId = 'fixture-order';
const ownProduct = { id: 'fixture-product-a', name: 'Own item', farmer_id: farmerId };
const otherProduct = { id: 'fixture-product-b', name: 'Other item', farmer_id: 'fixture-other-farmer' };
const fixtureHeader = {
    id: orderId, status: 'PENDING_HARVEST', created_at: '2026-01-01T12:00:00Z',
    customer_name: '   Ada Example', customer_phone: 'fixture-private-phone', customer_address: 'fixture-private-address',
    payment_method: 'COD', payment_status: 'COD_PENDING', total_amount: 5000,
};
function ownLine(index: number, quantity = 1, price = 101) {
    return {
        id: String(index).padStart(4, '0'), order_id: orderId, product_id: ownProduct.id,
        product_name: ownProduct.name, quantity, price_locked: price, products: ownProduct,
    };
}
type Row = Record<string, unknown>;
let header: typeof fixtureHeader;
let lines: ReturnType<typeof ownLine>[];
let hasFarmer: boolean;
let failLinePage: boolean;
let gatewayRowCap: number;
const selections: Array<[string, string]> = [];
const mockFrom = jest.fn((table: string) => {
    let rows: Row[];
    switch (table) {
        case 'farmers': rows = hasFarmer ? [{ id: farmerId, user_id: 'fixture-auth-uid' }] : []; break;
        case 'products': rows = [ownProduct, otherProduct]; break;
        case 'order_items': rows = [...lines]; break;
        case 'orders': rows = [header]; break;
        default: throw new Error('Unexpected fixture table ' + table);
    }
    let fail = false;
    let limit = rows.length;
    const query = {
        select: (columns: string) => { selections.push([table, columns]); return query; },
        eq: (key: string, value: unknown) => {
            if (key === 'order_items.products.farmer_id') {
                rows = rows.filter(row => lines.some(line => line.order_id === row.id && line.products.farmer_id === value));
            } else if (key === 'products.farmer_id') {
                rows = rows.filter(row => (row.products as typeof ownProduct).farmer_id === value);
            } else {
                rows = rows.filter(row => row[key] === value);
            }
            return query;
        },
        in: (key: string, values: string[]) => { rows = rows.filter(row => values.includes(String(row[key]))); return query; },
        gt: (key: string, cursor: string) => {
            rows = rows.filter(row => String(row[key]) > cursor);
            fail = failLinePage;
            return query;
        },
        order: (key: string) => {
            if (key === 'id') rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
            return query;
        },
        limit: (size: number, options?: { referencedTable: string }) => {
            if (!options?.referencedTable) limit = Math.min(size, gatewayRowCap);
            return query;
        },
        single: async () => ({ data: rows[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[] | null; error: { code: string } | null }) => void) =>
            resolve(fail ? { data: null, error: { code: 'fixture-page-error' } } : { data: rows.slice(0, limit), error: null }),
    };
    return query;
});

const req = () => new NextRequest('http://localhost/api/farmer/orders');
beforeEach(() => {
    header = { ...fixtureHeader };
    lines = [ownLine(1)];
    hasFarmer = true;
    failLinePage = false;
    gatewayRowCap = 1000;
    selections.length = 0;
    mockFrom.mockClear();
});

it('returns all 201 lines for an ordinary single-seller order', async () => {
    lines = Array.from({ length: 201 }, (_, i) => ownLine(i + 1));
    const res = await GET(req());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.orders[0].items).toHaveLength(201);
    expect(body.orders[0].sellerSubtotalPaise).toBe(20_301);
});

it('keeps the exact seller projection invariant when only the co-seller changes', async () => {
    lines = [ownLine(1, 0.25), ownLine(2, 0.25), {
        ...ownLine(3, 1, 999), product_id: otherProduct.id, product_name: otherProduct.name, products: otherProduct,
    }];
    const before = await (await GET(req())).json();
    header.total_amount += 999;
    lines[2] = { ...lines[2], quantity: 2 };
    const after = await (await GET(req())).json();
    expect(before).toEqual({
        success: true,
        orders: [{
            id: orderId, createdAt: header.created_at, status: header.status, customerDisplay: 'A***',
            items: [{ name: ownProduct.name, quantity: 0.25, priceLocked: 101 }, { name: ownProduct.name, quantity: 0.25, priceLocked: 101 }],
            sellerSubtotalPaise: 51,
        }],
    });
    expect(after).toEqual(before);
    expect(header.total_amount).toBe(fixtureHeader.total_amount + 999);
    expect(selections.filter(([table]) => table === 'orders').every(([, select]) =>
        !/total_amount|customer_phone|customer_address|cluster_id|payment_/.test(select))).toBe(true);
});

it('continues paging until empty even when the data API caps the page size', async () => {
    lines = Array.from({ length: 201 }, (_, i) => ownLine(i + 1, 0.25, 19));
    gatewayRowCap = 73;
    const body = await (await GET(req())).json();
    expect(body.orders[0].items).toHaveLength(201);
    expect(body.orders[0].sellerSubtotalPaise).toBe(955);
});

it('returns no order without an attributed seller line', async () => {
    lines = [{ ...ownLine(1), product_id: otherProduct.id, products: otherProduct }];
    expect((await (await GET(req())).json()).orders).toEqual([]);
});

it('stops before order reads when the verified Auth UID has no linked farmer', async () => {
    hasFarmer = false;
    expect((await GET(req())).status).toBe(404);
    expect(mockFrom.mock.calls).toEqual([['farmers']]);
});

it('fails closed on a later line page error', async () => {
    lines = Array.from({ length: 201 }, (_, i) => ownLine(i + 1));
    failLinePage = true;
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect((await res.json()).orders).toBeUndefined();
});
