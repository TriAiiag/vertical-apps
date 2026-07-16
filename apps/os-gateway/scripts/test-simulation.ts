const fetch = require('node-fetch');

async function runSimulation() {
    console.warn("🌙 Triggering Nightly 2AM Simulation Suite...");
    
    try {
        const response = await fetch("http://localhost:3000/api/cron/simulation", {
            method: "GET",
            headers: { "Content-Type": "application/json" }
        });

        const result = await response.json();
        console.warn("Simulation Result:", JSON.stringify(result, null, 2));

        if (result.success) {
            console.warn("\n✅ Simulation Suite Executed Successfully!");
            console.warn(`📊 Total Simulated: ${result.summary.total_detections_simulated}`);
            console.warn(`⏱️ Execution Time: ${result.summary.execution_time_seconds}s`);
        } else {
            console.error("\n❌ Simulation Suite Failed:", result.error);
        }
    } catch (err) {
        console.error("\n❌ Request Error (Server might be offline):", err.message);
        console.warn("\n💡 Note: To verify the logic directly without a running server, use 'verify-simulation-logic.ts'.");
    }
}

runSimulation();
