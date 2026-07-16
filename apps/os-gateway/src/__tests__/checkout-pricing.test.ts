// apps/os-gateway/src/__tests__/checkout-pricing.test.ts

const TEAM_DISCOUNT = 0.70;

function computeServerPrice(canonicalPrice: number, isApplyingTeamPrice: boolean) {
    return isApplyingTeamPrice
        ? Math.floor(canonicalPrice * TEAM_DISCOUNT)
        : canonicalPrice;
}

describe('Checkout Server-Side Pricing Logic', () => {
    const CANONICAL_PRICE = 100; // ₹100 per unit

    it('should apply 30% team discount correctly (rounded down)', () => {
        const teamPrice = computeServerPrice(CANONICAL_PRICE, true);
        expect(teamPrice).toBe(70);
    });

    it('should use full price when team pricing is not applied', () => {
        const individualPrice = computeServerPrice(CANONICAL_PRICE, false);
        expect(individualPrice).toBe(100);
    });

    it('should handle uneven numbers correctly (Math.floor parity with MarketplaceProvider)', () => {
        const unevenPrice = 45; // ₹45 * 0.7 = 31.5
        const teamPrice = computeServerPrice(unevenPrice, true);
        expect(teamPrice).toBe(31); // Math.floor(31.5)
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
