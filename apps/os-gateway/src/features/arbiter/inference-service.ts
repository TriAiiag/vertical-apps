import { sovereignRouter } from '@/lib/ai/sov-stack/ensemble-router';
import { fetchBiocontrolContext, buildEarthEngineContext } from '@/lib/ai/disease-detection';
import { WeatherPort } from '@/lib/ports/weather-port';
import { OpenMeteoWeatherAdapter } from '@/lib/adapters/open-meteo-weather-adapter';
import { EarthEngineContext } from '@/lib/ai/conflict-types';
import { BiocontrolContext } from '@/lib/ai/geospatial-cache';
import { ARBITER_THRESHOLDS } from '@/lib/config/arbiter-thresholds';

// Default adapter
const defaultWeatherPort = new OpenMeteoWeatherAdapter();

export interface InferenceResult {
    vision: {
        disease: string;
        pattern_type: string;
        confidence: number;
        affected_area_pct: number;
        severity: string;
    };
    environment: EarthEngineContext;
    biocontrol: BiocontrolContext;
    conflict: {
        conflict_score: number;
        conflict_level: 'NONE' | 'SOFT' | 'HARD' | 'CRITICAL';
        reasoning: string;
    };
    visionModelUsed: string;
    rawVisionOutput: any;
    crop_loss_risk_pct: number;
}

export class InferenceService {
    /**
     * Orchestrates the Mixture-of-Experts (MoE) inference flow.
     * Parallelizes vision, climate, and biocontrol experts.
     */
    static async runEnsembleInference(
        images: string[],
        lat: number,
        lng: number,
        crop_name?: string,
        crops: string[] = [],
        farmer_profile?: any,
        voiceNotes?: string,
        weatherPort: WeatherPort = defaultWeatherPort
    ): Promise<InferenceResult> {
        
        const climatePromise = (async () => {
            try {
                return await weatherPort.fetchWeather(lat, lng);
            } catch (err) {
                console.warn("[InferenceService] Weather fetch failed, using fallback.", err);
                return { 
                    daily: { temperature_2m_max: [30], relative_humidity_2m_max: [60] } 
                } as any;
            }
        })();

        const biocontrolPromise = (async () => {
            try {
                return await fetchBiocontrolContext(lat, lng);
            } catch (err) {
                console.warn("[InferenceService] Biocontrol fetch failed, using fallback.", err);
                return { override_signal: false } as any;
            }
        })();
        
        const visionPromise = (async () => {
            try {
                return await sovereignRouter.routeInference(
                    {
                        imageBase64: images[0],
                        voiceNotes: voiceNotes || "Multi-Photo Scan", 
                        crop_name,
                        climate: climatePromise, // Pass the promise to enable parallel vision start
                        farmer_profile
                    },
                    { lat, lng },
                    farmer_profile?.farmer_id,
                    crops.length > 0 ? crops : (crop_name ? [crop_name] : [])
                );
            } catch (err) {
                console.error("[InferenceService] Vision inference failed critically.", err);
                return { 
                    data: { disease: "Analysis Timed Out", confidence: 0.1, affected_area_pct: 0, severity: 'unknown' },
                    confidence: 0.1,
                    reasoning: "The Sovereign AI cluster is currently under high load. Defaulting to safe-mode escalation."
                } as any;
            }
        })();

        const [ensembleResults, climateData, biocontrolContext] = await Promise.all([
            visionPromise,
            climatePromise,
            biocontrolPromise
        ]);

        const diag = ensembleResults.data?.disease || "Analysis Inconclusive";
        const vision = {
            disease: diag,
            pattern_type: this.inferPatternType(diag),
            confidence: ensembleResults.confidence * 100,
            affected_area_pct: ensembleResults.data?.affected_area_pct ?? 15,
            severity: ensembleResults.data?.severity ?? 'medium'
        };

        const environment = buildEarthEngineContext(climateData);
        
        // Map MoE results back to Arbiter's conflict-gate structure
        const tensionScore = 1 - ensembleResults.confidence;
        let level: 'NONE' | 'SOFT' | 'HARD' | 'CRITICAL' = 'NONE';
        if (tensionScore > 0.85) level = 'CRITICAL';
        else if (tensionScore > 0.65) level = 'HARD';
        else if (tensionScore > 0.35) level = 'SOFT';

        const conflict = {
            conflict_score: tensionScore,
            conflict_level: level,
            reasoning: ensembleResults.reasoning || "MoE Synthesis Complete"
        };

        return {
            vision,
            environment,
            biocontrol: biocontrolContext,
            conflict,
            visionModelUsed: "MoE-Sovereign-Stack",
            rawVisionOutput: ensembleResults,
            crop_loss_risk_pct: Math.round((1 - ensembleResults.confidence) * 100)
        };
    }

    /**
     * Maps the Pathologist's raw disease string to a structured pattern_type.
     */
    static inferPatternType(disease: string): 'fungal' | 'bacterial' | 'viral' | 'pest' | 'abiotic' | 'nutrient' | 'unknown' {
        const d = (disease || "").toLowerCase();
        if (d.includes('blight') || d.includes('mildew') || d.includes('rust') || d.includes('fungal') || d.includes('spot')) return 'fungal';
        if (d.includes('wilt') || d.includes('bacterial') || d.includes('erwinia')) return 'bacterial';
        if (d.includes('mosaic') || d.includes('virus') || d.includes('curl')) return 'viral';
        if (d.includes('aphid') || d.includes('mite') || d.includes('pest') || d.includes('borer') || d.includes('thrip') || d.includes('miner')) return 'pest';
        if (d.includes('deficiency') || d.includes('nitrogen') || d.includes('calcium')) return 'nutrient';
        if (d.includes('stress') || d.includes('burn') || d.includes('heat') || d.includes('drought')) return 'abiotic';
        return 'unknown';
    }
}
