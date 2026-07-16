/**
 * PHASE 6.1: MULTI-CROP SPECTRAL ANALYZER
 * Compares current harvest spectral data against species-specific baselines.
 */

export interface SpectralData {
    iron?: number;
    fiber?: number;
    vitaminA?: number;
    antioxidants?: number;
    betaCarotene?: number;
    lycopene?: number;
    capsaicin?: number;
    timestamp: string;
}

export type Species = 'SPINACH' | 'CARROT' | 'TOMATO' | 'CHILI';

export class SpectralAnalyzer {
    // Scientific Baseline Vault (Anchors from Asus TUF)
    private static BASELINE_VAULT: Record<Species, { target: string, value: number }> = {
        SPINACH: { target: "Iron", value: 2.7 },
        CARROT: { target: "Beta-Carotene", value: 8.3 },
        TOMATO: { target: "Lycopene", value: 3.1 },
        CHILI: { target: "Capsaicin", value: 0.12 }
    };

    /**
     * Determines the species from the product name.
     */
    private static detectSpecies(productName: string): Species {
        const name = productName.toUpperCase();
        if (name.includes('SPINACH')) return 'SPINACH';
        if (name.includes('CARROT')) return 'CARROT';
        if (name.includes('TOMATO')) return 'TOMATO';
        if (name.includes('CHILI')) return 'CHILI';
        return 'SPINACH'; // Default fallback
    }

    /**
     * Calculates the nutrient density delta percentage vs species-specific baseline.
     */
    public static calculateNutrientDelta(productName: string, current: SpectralData): {
        overallDelta: number;
        targetNutrient: string;
        nutrientHighlights: { nutrient: string; delta: number; value: number }[]
    } {
        const species = this.detectSpecies(productName);
        const anchor = this.BASELINE_VAULT[species];

        // Map common property names to internal data
        const nutrientMap: Record<string, number | undefined> = {
            "Iron": current.iron,
            "Beta-Carotene": current.betaCarotene,
            "Lycopene": current.lycopene,
            "Capsaicin": current.capsaicin,
            "Fiber": current.fiber,
            "Vitamin A": current.vitaminA,
            "Antioxidants": current.antioxidants
        };

        const currentValue = nutrientMap[anchor.target] || 0;
        const targetDelta = ((currentValue - anchor.value) / anchor.value) * 100;

        // Generate highlights based on detected signals
        const highlights = [
            { nutrient: anchor.target, delta: Math.round(targetDelta), value: currentValue }
        ];

        // Add additional markers if present in the data
        if (current.fiber) highlights.push({ nutrient: "Fiber", delta: 0, value: current.fiber });
        if (current.antioxidants) highlights.push({ nutrient: "Antioxidants", delta: 0, value: current.antioxidants });

        return {
            overallDelta: Math.round(targetDelta),
            targetNutrient: anchor.target,
            nutrientHighlights: highlights
        };
    }

    /**
     * The '5x Pitch' Multiplier for dried/weather-stressed crops.
     */
    public static getResilienceMultiplier(isDried: boolean): number {
        return isDried ? 5 : 1;
    }
}
