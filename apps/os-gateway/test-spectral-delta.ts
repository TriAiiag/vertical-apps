import { SpectralAnalyzer, SpectralData } from "./src/lib/spectral/spectral-analyzer";

async function runSpectralDeltaTest() {
    console.warn("🚀 [Spectral-Delta-Test] Initializing Multi-Crop Harvest Audit...");

    // 1. Verify SPINACH (Target: Iron, Baseline: 2.7)
    const currentSpinach: SpectralData = {
        iron: 3.1, // +15% delta
        timestamp: new Date().toISOString()
    };
    const spinachResult = SpectralAnalyzer.calculateNutrientDelta("Fresh Spinach", currentSpinach);
    console.warn(`\n🌿 Product: Fresh Spinach | Target: ${spinachResult.targetNutrient}`);
    console.warn(`Overall Density Delta: +${spinachResult.overallDelta}%`);

    // 2. Verify CARROT (Target: Beta-Carotene, Baseline: 8.3)
    const currentCarrot: SpectralData = {
        betaCarotene: 9.5, // +14% delta
        timestamp: new Date().toISOString()
    };
    const carrotResult = SpectralAnalyzer.calculateNutrientDelta("Organic Carrot", currentCarrot);
    console.warn(`\n🥕 Product: Organic Carrot | Target: ${carrotResult.targetNutrient}`);
    console.warn(`Overall Density Delta: +${carrotResult.overallDelta}%`);

    const passed = spinachResult.overallDelta === 15 && carrotResult.overallDelta === 14;

    if (passed) {
        console.warn("\n✅ TEST PASSED: Species-specific auto-switch and delta calculations verified.");
    } else {
        console.error("\n❌ TEST FAILED: Diagnostic mismatch in multi-crop vault.");
    }

    console.warn("\n🏁 [Spectral-Delta-Test] VERIFICATION COMPLETE.");
}

runSpectralDeltaTest();
