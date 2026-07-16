/**
 * PHASE 5.1: RESILIENCE & NUTRIENT PIVOT
 * This logic protects farmers during inclement weather by boosting 
 * the perceived and financial value of "Resilient" (dehydrated/sun-dried) crops.
 */

export interface ResilienceStatus {
    isStressed: boolean;
    stressType?: 'Heat' | 'Monsoon' | 'Drought';
    resilienceMultiplier: number;
    pitch: string;
    tierTag: string;
}

export class ResilienceLogic {
    /**
     * Calculates resilience status based on GPS and Weather metadata.
     */
    public static getResilienceStatus(
        lat: number,
        lng: number,
        currentTemp: number,
        humidity: number
    ): ResilienceStatus {
        const isHeatStress = currentTemp > 40;
        const isMonsoonStress = humidity > 85;

        if (isHeatStress) {
            return {
                isStressed: true,
                stressType: 'Heat',
                resilienceMultiplier: 1.25, // 25% price boost for survivalist crops
                pitch: "5x Nutrient Concentration (Heat-Resilient)",
                tierTag: "RESILIENT"
            };
        }

        if (isMonsoonStress) {
            return {
                isStressed: true,
                stressType: 'Monsoon',
                resilienceMultiplier: 1.15,
                pitch: "Fungal-Resistant Vitality",
                tierTag: "RESILIENT"
            };
        }

        return {
            isStressed: false,
            resilienceMultiplier: 1.0,
            pitch: "Standard Fresh Density",
            tierTag: "HERITAGE_DAILY"
        };
    }

    /**
     * Adjusts product data based on resilience status.
     */
    public static applyResiliencePivot(product: any, status: ResilienceStatus) {
        if (status.isStressed) {
            return {
                ...product,
                teamPrice: Math.round(product.teamPrice * status.resilienceMultiplier),
                price: Math.round(product.price * status.resilienceMultiplier),
                isDehydrated: true,
                nutrientPitch: status.pitch,
                tier: status.tierTag
            };
        }
        return product;
    }
}
