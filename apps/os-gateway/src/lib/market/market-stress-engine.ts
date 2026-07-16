/**
 * PHASE 5.9: THE MARKET STRESS ENGINE (Predictive Ecosystem Pricing)
 * 
 * Objective: Connect the OS's disease detection capability directly to
 * customer pricing, protecting the farmer before a crisis hits.
 */

export interface WeatherContext {
    humidityPercent: number;
    tempCelsius: number;
    rainfallForecastMm?: number;
}

export interface DiseaseMetric {
    diseaseLabel: string; // e.g., 'Tomato_Early_Blight'
    activeCasesInDistrict: number;
    transmissionRateMultiplier: number;
}

export class MarketStressEngine {
    /**
     * Triggered every 6 hours by the Jayeone Backend to update the public store.
     * Returns a multiplier (e.g. 1.15) to be applied to the farmer's current price.
     */
    public calculateMultiplier(cropName: string, weather: WeatherContext, metrics: DiseaseMetric): number {
        console.warn(`[Market-Stress] 📊 Analyzing Ecosystem Health for ${cropName}...`);

        let multiplier = 1.0;

        // 1. Predictive Weather Stress
        // e.g., Blight loves 80%+ humidity and temps between 24C-29C.
        if (cropName.includes('Tomato') && weather.humidityPercent >= 80 && weather.tempCelsius > 24) {
            console.warn(`[Market-Stress] ⚠️ High Blight Risk Forecast (Humidity: ${weather.humidityPercent}%). Adding 15% Protective Buffer.`);
            multiplier *= 1.15;
        }

        // 2. Active Disease Stress
        // If 50 farms log the same issue, the supply is actively crashing.
        if (metrics.activeCasesInDistrict > 50) {
            console.warn(`[Market-Stress] 🚨 Severe Outbreak Detected: ${metrics.diseaseLabel}. Supply shock imminent.`);
            multiplier *= 1.30;
        }

        console.warn(`[Market-Stress] 💰 Final Ecosystem Multiplier set to ${multiplier.toFixed(2)}x.\n`);
        return multiplier;
    }
}

export const marketStressEngine = new MarketStressEngine();
