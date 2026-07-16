import { ResilienceLogic } from "./src/lib/resilience-logic";

async function runResilienceSimulation() {
    console.warn("🚀 [Resilience-Pivot] Starting Weather-Stress Simulation...");

    const mockProduct = {
        id: "spinach-123",
        name: "Sun-Dried Spinach",
        price: 200,
        teamPrice: 150,
        tier: "HERITAGE_DAILY"
    };

    // Scenario 1: Scorching Heat (42C) in Narpala
    console.warn("\n☀️ Scenario 1: Scorching Heat (42°C) detected via GPS-Weather Sync");
    const statusHeat = ResilienceLogic.getResilienceStatus(14.65, 77.81, 42, 40);
    const boostedProduct = ResilienceLogic.applyResiliencePivot(mockProduct, statusHeat);

    console.warn(`- Stressed: ${statusHeat.isStressed ? "✅ YES" : "❌ NO"}`);
    console.warn(`- New Tier: ${boostedProduct.tier}`);
    console.warn(`- New Team Price: ₹${boostedProduct.teamPrice} (Boosted from ₹150)`);
    console.warn(`- Pitch: ${boostedProduct.nutrientPitch}`);

    // Scenario 2: Normal Weather (30C)
    console.warn("\n🌤️ Scenario 2: Normal Weather (30°C) detected");
    const statusNormal = ResilienceLogic.getResilienceStatus(14.65, 77.81, 30, 40);
    const normalProduct = ResilienceLogic.applyResiliencePivot(mockProduct, statusNormal);

    console.warn(`- Stressed: ${statusNormal.isStressed ? "✅ YES" : "❌ NO"}`);
    console.warn(`- price: ₹${normalProduct.teamPrice} (Stable)`);

    const passed = statusHeat.isStressed === true &&
        boostedProduct.teamPrice > 150 &&
        boostedProduct.tier === "RESILIENT" &&
        statusNormal.isStressed === false;

    if (passed) {
        console.warn("\n✅ SIMULATION GREEN: Resilience Pivot accurately protects farmer margins during climate stress.");
    } else {
        console.error("\n❌ SIMULATION FAILED: Boost logic error.");
        process.exit(1);
    }
}

runResilienceSimulation();
