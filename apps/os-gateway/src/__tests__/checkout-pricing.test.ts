// apps/os-gateway/src/__tests__/checkout-pricing.test.ts
//
// G-9 (r225f, issue #103): the server charges the canonical price — full
// stop. The 30% "team discount" branch is deleted from PriceResolver; these
// tests pin the neutralization so it cannot silently return. The legacy
// local TEAM_DISCOUNT mirror (and its Math.floor parity tests) died with
// the branch it mirrored.

import { PriceResolver } from '@/features/checkout/price-resolver';
import { getSupabaseServerAdmin } from '@/lib/supabase';

jest.mock('@/lib/supabase');

function mockCatalog(rows: any[]) {
    const mockSupabase = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        in: jest.fn().mockResolvedValue({ data: rows, error: null })
    };
    (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
}

describe('Checkout Server-Side Pricing Logic (G-9: full price always)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('locks the canonical price even when the item carries a lower teamPrice', async () => {
        mockCatalog([{ id: 'prod-1', price_per_unit: 10000, available_quantity: 50, unit: 'kg' }]);

        const { orderItemsValidated, serverComputedTotal } = await PriceResolver.resolvePrices([
            { id: 'prod-1', name: 'Tomato', quantity: 1, individualPrice: 10000, teamPrice: 7000 }
        ]);

        expect(orderItemsValidated[0].price_locked).toBe(10000);
        expect(serverComputedTotal).toBe(10000);
    });

    it('never charges the old 70% floor (₹45.50 SKU must not lock at ₹31.85)', async () => {
        mockCatalog([{ id: 'prod-2', price_per_unit: 4550, available_quantity: 50, unit: 'kg' }]);

        const { orderItemsValidated, serverComputedTotal } = await PriceResolver.resolvePrices([
            { id: 'prod-2', name: 'Drumstick', quantity: 1, individualPrice: 4550, teamPrice: 3185 }
        ]);

        // Math.floor(4550 * 0.70) === 3185 — the old discounted lock.
        expect(orderItemsValidated[0].price_locked).toBe(4550);
        expect(serverComputedTotal).toBe(4550);
    });

    it('dev fallback path charges individualPrice only (mock items)', async () => {
        const prevEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'test';
        try {
            mockCatalog([]);

            const { orderItemsValidated, serverComputedTotal } = await PriceResolver.resolvePrices([
                { id: 'mock-1', name: 'Mock Greens', quantity: 2, individualPrice: 2000, teamPrice: 1400 }
            ]);

            expect(orderItemsValidated[0].price_source).toBe('fallback_mock');
            expect(orderItemsValidated[0].price_locked).toBe(2000);
            expect(serverComputedTotal).toBe(4000);
        } finally {
            process.env.NODE_ENV = prevEnv;
        }
    });

    describe('Production Environment Constraints (Mental Model)', () => {
        // This mirrors the logic in checkout/route.ts:232
        const isMockProduct = (id: string) => id.includes('mock');
        const isProduction = true;

        it('should reject mock products if in production', () => {
            const productId = 'mock_product_123';
            const shouldReject = isProduction && isMockProduct(productId);
            expect(shouldReject).toBe(true);
        });

        it('should allow real products in production', () => {
            const productId = 'prod_real_456';
            const shouldReject = isProduction && isMockProduct(productId);
            expect(shouldReject).toBe(false);
        });
    });
});
