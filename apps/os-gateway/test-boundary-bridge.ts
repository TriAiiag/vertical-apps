import { identifyDisease } from "./src/lib/ai/disease-detection";
import { PlotBoundary } from "./src/lib/geo/fence-walker";

async function runBoundaryBridgeSimulation() {
    console.warn("🚀 [Boundary-Bridge] Starting Kumar Persona Simulation...");

    const KUMAR_PLOT: PlotBoundary = {
        id: "kumar-plot-1",
        ownerId: "kumar-farmer",
        isVerified: true,
        points: [
            { lat: 14.650, lng: 77.810 },
            { lat: 14.655, lng: 77.810 },
            { lat: 14.655, lng: 77.815 },
            { lat: 14.650, lng: 77.815 }
        ]
    };

    // Scenario 1: Inside the Fence
    console.warn("\n🌾 Scenario 1: Recording INSIDE Kumar's Plot (14.652, 77.812)");
    const resultInside = await identifyDisease(["img1", "img2", "img3", "img4_red_soil"], 14.652, 77.812, undefined, [KUMAR_PLOT]);
    console.warn(`- Status: ${resultInside.isWithinBoundary ? "✅ VERIFIED SOURCE" : "❌ EXTERNAL"}`);
    console.warn(`- Plot ID: ${resultInside.sourcePlotId}`);

    // Scenario 2: Outside the Fence (5km away)
    console.warn("\n🛣️  Scenario 2: Recording OUTSIDE Kumar's Plot (14.700, 77.850)");
    const resultOutside = await identifyDisease(["img1", "img2", "img3", "img4_red_soil"], 14.700, 77.850, undefined, [KUMAR_PLOT]);
    console.warn(`- Status: ${resultOutside.isWithinBoundary ? "✅ VERIFIED SOURCE" : "❌ EXTERNAL SOURCE"}`);

    const passed = resultInside.isWithinBoundary === true && resultOutside.isWithinBoundary === false;

    if (passed) {
        console.warn("\n✅ SIMULATION GREEN: Boundary Bridge accurately distinguished between on-fence and external harvests.");
    } else {
        console.error("\n❌ SIMULATION FAILED: Boundary verification logic error.");
        process.exit(1);
    }
}

runBoundaryBridgeSimulation();
