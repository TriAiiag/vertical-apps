import { SpectralAnalyzer, SpectralData } from "../spectral/spectral-analyzer";
import { getLocalHealingAdvice, getCompanionAdvice } from "./local-wisdom";
import { suggestHealthBenefits } from "./suggest-benefits";
import { formatPublicJournal } from "./public-journal";
import { getSupabase } from "../supabase";

/**
 * PHASE 4.9.5: THE NLP MEDIATOR (Sovereign Intelligence)
 */

export interface NutrientPulseReport {
    productId: string;
    productName: string;
    timestamp: string;
    spectralDelta: number;
    healthInsights: string[];
    ecologicalContext: string;
    restorationStory: string;
    safetyDisclaimer: string;
    batchId?: string;
}

export class NLPMediator {
    public static async generateNutrientPulseReport(
        productName: string,
        currentSpectral: SpectralData,
        description: string,
        productId: string = "mock-id-123",
        batchId?: string
    ): Promise<NutrientPulseReport> {
        const supabase = getSupabase();

        // 1. Check Cache (Phase 6.0 Efficiency)
        const { data: cached } = await (supabase as any)
            .from('pulse_report_cache')
            .select('payload')
            .eq('product_id', productId)
            .maybeSingle();

        if (cached?.payload) {
            console.warn(`📡 [NLP-Mediator] Cache Hit for ${productName}. Returning pre-generated report.`);
            return cached.payload as NutrientPulseReport;
        }

        console.warn(`📡 [NLP-Mediator] Cache Miss. Synthesizing Pulse Report for ${productName}...`);

        // 2. Calculate Spectral Delta (Phase 5.1 Science)
        const spectralResult = SpectralAnalyzer.calculateNutrientDelta(productName, currentSpectral);

        // 3. Extract Health Insights
        const healthBenefits = await suggestHealthBenefits(productName, description);
        const healthInsights = healthBenefits.map(b => b.reasoning);

        // 4. Extract Ecological Context
        const companion = getCompanionAdvice(productName);
        const ecologicalContext = companion
            ? `Grown alongside ${companion.companion}, which ${companion.benefit}`
            : "Cultivated in a balanced Narpala polyculture.";

        // 5. Generate Restoration Story
        const journal = formatPublicJournal([{ vitality_score: 9.8, created_at: Date.now() }]);
        const restorationStory = journal[0].narrative;

        const report: NutrientPulseReport = {
            productId,
            batchId,
            productName,
            timestamp: new Date().toISOString(),
            spectralDelta: spectralResult.overallDelta,
            healthInsights,
            ecologicalContext,
            restorationStory,
            safetyDisclaimer: "Scientific Fact: Jayeone AI verifies nutrient density via harvest-time spectral analysis. This data is for nutritional awareness."
        };

        // 6. Save to Cache
        await (supabase as any)
            .from('pulse_report_cache')
            .upsert({
                product_id: productId,
                batch_id: batchId,
                payload: report
            });

        return report;
    }
}
