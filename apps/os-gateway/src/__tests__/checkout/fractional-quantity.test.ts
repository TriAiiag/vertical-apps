/**
 * P0-1: Fractional Quantity & Escrow Release Parity Test Battery
 * (Issue #103, Dispatch r192)
 *
 * Verifies the 3-layer fractional quantity contract:
 *   1. Zod checkout schema admits dyadic quarter fractions (0.25, 0.50, 0.75, 1.00...)
 *      and strictly rejects non-dyadic floats (0.1, 0.33) and non-positives.
 *   2. PriceResolver enforces unit-aware steppers (kg allows 0.25 multiples; bunch/piece
 *      enforces whole integers) and accumulates totals via per-line Math.round(price * qty).
 *   3. Telugu measure-word formatter produces culturally exact Santha / Rythu Bazar terms.
 *   4. Mathematical bit-identity: TypeScript Math.round accumulator is bit-identical to
 *      PostgreSQL SUM(ROUND(oi.quantity * oi.price_locked))::BIGINT (resolving the 1-paise gap).
 */

import { checkoutItemSchema } from '@/features/checkout/schemas';
import { PriceResolver } from '@/features/checkout/price-resolver';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { formatMeasureQuantity, formatMeasureQuantityBilingual } from '@jayeone/shared-logic';

jest.mock('@/lib/supabase');

describe('P0-1 Layer 1: Zod Schema Fractional Validation', () => {
    it('accepts valid dyadic quarter fractions (0.25, 0.50, 0.75, 1.0, 2.25)', () => {
        const validQuantities = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.25, 10];
        for (const qty of validQuantities) {
            const result = checkoutItemSchema.safeParse({
                id: 'prod-uuid-1',
                name: 'Fresh Drumstick / మునగకాయ',
                quantity: qty,
                individualPrice: 4550,
            });
            expect(result.success).toBe(true);
        }
    });

    it('rejects non-quarter decimal quantities (0.1, 0.33, 1.15)', () => {
        const invalidQuantities = [0.1, 0.2, 0.33, 0.7, 1.15, 2.1];
        for (const qty of invalidQuantities) {
            const result = checkoutItemSchema.safeParse({
                id: 'prod-uuid-1',
                name: 'Fresh Drumstick / మునగకాయ',
                quantity: qty,
                individualPrice: 4550,
            });
            expect(result.success).toBe(false);
        }
    });

    it('rejects zero and negative quantities', () => {
        const invalidQuantities = [0, -0.25, -1, -5];
        for (const qty of invalidQuantities) {
            const result = checkoutItemSchema.safeParse({
                id: 'prod-uuid-1',
                name: 'Fresh Drumstick / మునగకాయ',
                quantity: qty,
                individualPrice: 4550,
            });
            expect(result.success).toBe(false);
        }
    });
});

describe('P0-1 Layer 2: Unit-Aware Validation & Per-Line Rounding in PriceResolver', () => {
    let mockSupabase: any;

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('allows 0.25 kg drumstick and calculates rounded integer paise', async () => {
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            in: jest.fn().mockResolvedValue({
                data: [
                    { id: 'drumstick-1', price_per_unit: 4550, available_quantity: 50, unit: 'kg' }
                ],
                error: null
            })
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        const { orderItemsValidated, serverComputedTotal } = await PriceResolver.resolvePrices([
            { id: 'drumstick-1', name: 'Drumstick', quantity: 0.25 }
        ], false);

        expect(orderItemsValidated).toHaveLength(1);
        expect(orderItemsValidated[0].quantity).toBe(0.25);
        // Math.round(4550 * 0.25) = Math.round(1137.5) = 1138 paise
        expect(serverComputedTotal).toBe(1138);
        expect(Number.isInteger(serverComputedTotal)).toBe(true);
    });

    it('proves two 1137.5-paise lines total exactly 2276 paise on both sides', async () => {
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            in: jest.fn().mockResolvedValue({
                data: [
                    { id: 'drumstick-1', price_per_unit: 4550, available_quantity: 50, unit: 'kg' },
                    { id: 'drumstick-2', price_per_unit: 4550, available_quantity: 50, unit: 'kg' }
                ],
                error: null
            })
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        const { serverComputedTotal } = await PriceResolver.resolvePrices([
            { id: 'drumstick-1', name: 'Drumstick A', quantity: 0.25 },
            { id: 'drumstick-2', name: 'Drumstick B', quantity: 0.25 }
        ], false);

        // Line 1: Math.round(4550 * 0.25) = 1138
        // Line 2: Math.round(4550 * 0.25) = 1138
        // Total = 1138 + 1138 = 2276 paise.
        // (Pre-fix unrounded SUM would have yielded 1137.5 + 1137.5 = 2275.0, creating a 1-paise imbalance).
        expect(serverComputedTotal).toBe(2276);

        // Simulate PostgreSQL SUM(ROUND(oi.quantity * oi.price_locked))::BIGINT:
        const pgSimulatedSum = Math.round(0.25 * 4550) + Math.round(0.25 * 4550);
        expect(serverComputedTotal).toBe(pgSimulatedSum);
    });

    it('rejects fractional quantities on bunch/bundle units', async () => {
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            in: jest.fn().mockResolvedValue({
                data: [
                    { id: 'palak-1', price_per_unit: 2000, available_quantity: 50, unit: 'bunch' }
                ],
                error: null
            })
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        await expect(PriceResolver.resolvePrices([
            { id: 'palak-1', name: 'Palak Leaves', quantity: 0.25 }
        ], false)).rejects.toThrow(/Packaged or bundle items must be whole numbers/);
    });

    it('allows integer quantities on bunch units', async () => {
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            in: jest.fn().mockResolvedValue({
                data: [
                    { id: 'palak-1', price_per_unit: 2000, available_quantity: 50, unit: 'bunch' }
                ],
                error: null
            })
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        const { orderItemsValidated, serverComputedTotal } = await PriceResolver.resolvePrices([
            { id: 'palak-1', name: 'Palak Leaves', quantity: 2 }
        ], false);

        expect(orderItemsValidated[0].quantity).toBe(2);
        expect(serverComputedTotal).toBe(4000);
    });
});

describe('P0-1 Telugu Measure-Word Formatter', () => {
    it('formats kg quantities into authentic Telugu market phrases (natural forms, r195 NN-24)', () => {
        expect(formatMeasureQuantity(0.25, 'kg')).toBe('పావు కిలో');
        expect(formatMeasureQuantity(0.5, 'kg')).toBe('అర కిలో');
        expect(formatMeasureQuantity(0.75, 'kg')).toBe('750 గ్రాములు');
        expect(formatMeasureQuantity(1.0, 'kg')).toBe('1 కిలో');
        expect(formatMeasureQuantity(1.25, 'kg')).toBe('కిలో పావు');
        // NN-24: natural compound ఒకటిన్నర replaces the constructed calque కిలో సగం
        expect(formatMeasureQuantity(1.5, 'kg')).toBe('ఒకటిన్నర కిలో');
        expect(formatMeasureQuantity(1.75, 'kg')).toBe('కిలో ముప్పావు');
        expect(formatMeasureQuantity(2.0, 'kg')).toBe('2 కిలోలు');
        expect(formatMeasureQuantity(2.5, 'kg')).toBe('రెండున్నర కిలోలు');
        expect(formatMeasureQuantity(3.5, 'kg')).toBe('మూడున్నర కిలోలు');
        expect(formatMeasureQuantity(5.0, 'kg')).toBe('5 కిలోలు');
    });

    it('formats non-kg units into correct measure words', () => {
        expect(formatMeasureQuantity(1, 'bunch')).toBe('1 కట్ట');
        expect(formatMeasureQuantity(3, 'bunch')).toBe('3 కట్టలు');
        expect(formatMeasureQuantity(1, 'piece')).toBe('1 కాయ');
        expect(formatMeasureQuantity(4, 'piece')).toBe('4 కాయలు');
        expect(formatMeasureQuantity(1, 'box')).toBe('1 డబ్బా');
        expect(formatMeasureQuantity(2, 'box')).toBe('2 డబ్బాలు');
        expect(formatMeasureQuantity(0.5, 'liter')).toBe('అర లీటరు');
        expect(formatMeasureQuantity(0.75, 'liter')).toBe('750 ml');
        expect(formatMeasureQuantity(1.0, 'liter')).toBe('1 లీటరు');
        expect(formatMeasureQuantity(1.5, 'liter')).toBe('ఒకటిన్నర లీటరు');
    });

    it('formats the same quantity differently per locale — fraction vocabulary is per-language knowledge (owner i18n directive, r195)', () => {
        // Telugu: traditional quarter-words, compound AFTER the unit
        expect(formatMeasureQuantity(0.25, 'kg', 'te')).toBe('పావు కిలో');
        expect(formatMeasureQuantity(1.75, 'kg', 'te')).toBe('కిలో ముప్పావు');
        // Hindi: पाव / आधा / पौने-दो (2−¼) / डेढ़ — built from the NEXT integer
        expect(formatMeasureQuantity(0.25, 'kg', 'hi')).toBe('पाव किलो');
        expect(formatMeasureQuantity(0.5, 'kg', 'hi')).toBe('आधा किलो');
        expect(formatMeasureQuantity(0.75, 'kg', 'hi')).toBe('पौने एक किलो');
        expect(formatMeasureQuantity(1.25, 'kg', 'hi')).toBe('सवा किलो');
        expect(formatMeasureQuantity(1.5, 'kg', 'hi')).toBe('डेढ़ किलो');
        expect(formatMeasureQuantity(1.75, 'kg', 'hi')).toBe('पौने दो किलो');
        expect(formatMeasureQuantity(2.5, 'kg', 'hi')).toBe('ढाई किलो');
        expect(formatMeasureQuantity(3.5, 'kg', 'hi')).toBe('साढ़े तीन किलो');
        // English (India): decimal register — no traditional fraction words
        expect(formatMeasureQuantity(0.25, 'kg', 'en')).toBe('250 g');
        expect(formatMeasureQuantity(0.5, 'kg', 'en')).toBe('500 g');
        expect(formatMeasureQuantity(1.5, 'kg', 'en')).toBe('1.5 kg');
        // Non-kg vocabulary per locale
        expect(formatMeasureQuantity(3, 'bunch', 'hi')).toBe('3 गठ्ठर');
        expect(formatMeasureQuantity(3, 'bunch', 'en')).toBe('3 bunches');
    });

    it('formats bilingual strings for receipt transparency', () => {
        expect(formatMeasureQuantityBilingual(0.25, 'kg')).toBe('పావు కిలో (0.25 kg)');
        expect(formatMeasureQuantityBilingual(1, 'bunch')).toBe('1 కట్ట (1 bunch)');
    });
});
