/**
 * Test Suite: nutrition-logic
 * Source: src/lib/nutrition-logic.ts
 */
import { getRecommendedProducts, NUTRIENT_MAPPING } from '@/lib/nutrition-logic';

describe('getRecommendedProducts', () => {
    it('returns correct products for an exact nutrient focus match (Blood Sugar Balance)', () => {
        const result = getRecommendedProducts(['Blood Sugar Balance']);
        expect(result).toContain('Bitter Gourd');
        expect(result).toContain('Fenugreek');
        expect(result.length).toBeGreaterThan(0);
    });

    it('returns correct products for an exact nutrient focus match (Iron Powerhouse)', () => {
        const result = getRecommendedProducts(['Iron Powerhouse']);
        expect(result).toContain('Beetroot');
        expect(result).toContain('Pomegranate');
        expect(result.length).toBeGreaterThan(0);
    });

    it('returns empty array for unknown nutrient needs', () => {
        const result = getRecommendedProducts(['Unknown Fake Nutrient']);
        expect(result).toEqual([]);
    });

    it('handles legacy UI terms correctly', () => {
        const resultDiabetes = getRecommendedProducts(['diabetes']);
        expect(resultDiabetes).toContain('Bitter Gourd'); // Maps to Blood Sugar Balance

        const resultAnemia = getRecommendedProducts(['anemia']);
        expect(resultAnemia).toContain('Beetroot'); // Maps to Iron Powerhouse

        const resultLowIron = getRecommendedProducts(['low iron']);
        expect(resultLowIron).toContain('Beetroot'); // Maps to Iron Powerhouse

        const resultHypertension = getRecommendedProducts(['hypertension']);
        expect(resultHypertension).toContain('Garlic'); // Maps to Heart Rhythm

        const resultKids = getRecommendedProducts(['kids vitality']);
        expect(resultKids).toContain('Carrot'); // Maps to Growth & Vision
    });

    it('deduplicates products that appear in multiple profiles (e.g., Spinach)', () => {
        // Spinach is in Blood Sugar Balance, Iron Powerhouse, Heart Rhythm, and Growth & Vision
        const result = getRecommendedProducts(['Blood Sugar Balance', 'Iron Powerhouse']);
        
        // Count occurrences of 'Spinach'
        const spinachCount = result.filter(r => r === 'Spinach').length;
        
        // It should only appear once thanks to the Set
        expect(spinachCount).toBe(1);
    });

    it('returns empty array when input is empty', () => {
        const result = getRecommendedProducts([]);
        expect(result).toEqual([]);
    });

    it('is case insensitive', () => {
        const result1 = getRecommendedProducts(['blood sugar balance']);
        const result2 = getRecommendedProducts(['BLOOD SUGAR BALANCE']);
        expect(result1).toEqual(result2);
        expect(result1).toContain('Bitter Gourd');
    });
});
