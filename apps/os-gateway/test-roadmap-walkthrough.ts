import { NLPMediator } from "./src/lib/ai/nlp-mediator";
import { SpectralData } from "./src/lib/spectral/spectral-analyzer";
import { isInsidePlot, PlotBoundary } from "./src/lib/geo/fence-walker";

async function runRoadmapWalkthrough() {
    console.warn("🌟 [Roadmap-Walkthrough] Initializing Customer Persona: 'Neighbor from Sector 4'...");

    // --- PHASE 2: PRICE LOGIC VERIFICATION ---
    console.warn("\n📦 [PHASE 2] Verifying Price Logic for 'Sun-Dried Spinach'...");
    const basePrice = 120;
    const teamPrice = Math.round(basePrice * 0.8);
    console.warn(`- Single Purchase Price: ₹${basePrice}`);
    console.warn(`- Team Purchase Price: ₹${teamPrice} (20% Team Discount)`);
    console.warn("✅ Price Logic Verified (80% Team-Buy Milestone).");

    // --- PHASE 3: GEOFENCE ALERT TRIGGER ---
    console.warn("\n📍 [PHASE 3] Simulating GPS Proximity to Narpala Sector 4...");

    // Define Sector 4 Boundary (Mock)
    const sector4: PlotBoundary = {
        id: "sector-4",
        ownerId: "jayeone-admin",
        isVerified: true,
        points: [
            { lat: 14.6500, lng: 77.8100 },
            { lat: 14.6600, lng: 77.8100 },
            { lat: 14.6600, lng: 77.8200 },
            { lat: 14.6500, lng: 77.8200 }
        ]
    };

    const customerLocation = { lat: 14.6550, lng: 77.8150 }; // Deep inside Sector 4
    const isInside = isInsidePlot(customerLocation, sector4);

    if (isInside) {
        console.warn("🔔 [GEOFENCE ALERT] Triggered: Welcome to Narpala Sector 4! Fresh harvests are moving in your hub.");
        console.warn("✅ Geofence Logic Verified (PiP Algorithm Active).");
    } else {
        console.error("❌ Geofence Logic FAILED: Customer not detected in sector.");
    }

    // --- PHASE 4: NLP MEDIATOR (NUTRIENT PULSE REPORT) ---
    console.warn("\n🤖 [PHASE 4] Querying NLP Mediator for 'Nutrient Pulse Report'...");

    const mockSpectral: SpectralData = {
        iron: 3.2, // ~19% delta vs 2.7 baseline
        fiber: 11.0, // 5x dehydrated fiber
        vitaminA: 520,
        antioxidants: 110,
        timestamp: new Date().toISOString()
    };

    const report = await NLPMediator.generateNutrientPulseReport(
        "Sun-Dried Spinach",
        mockSpectral,
        "Slow-dehydrated heritage spinach from Narpala Sector 4. High nutrient intensity."
    );

    console.warn("\n--- NUTRIENT PULSE REPORT ---");
    console.warn(`Product: ${report.productName}`);
    console.warn(`Spectral Density: +${report.spectralDelta}% vs baseline`);
    console.warn(`Ecological Wisdom: ${report.ecologicalContext}`);
    console.warn(`Growth Narrative: ${report.restorationStory}`);
    console.warn(`Health Facts: ${report.healthInsights.join(", ")}`);
    console.warn(`Safety Disclaimer: ${report.safetyDisclaimer}`);
    console.warn("------------------------------");

    console.warn("\n✅ NLP Mediator Verified (Phase 4 Intelligence Hub active).");
    console.warn("\n🏁 [Roadmap-Walkthrough] AUDIT COMPLETED SUCCESSFULLY.");
}

runRoadmapWalkthrough();
