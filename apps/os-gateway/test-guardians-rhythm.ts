import { RhythmEngine } from "./src/lib/ai/intelligence-distiller";

async function runRhythmTests() {
    console.warn("==========================================");
    console.warn("🧪 TESTING GUARDIAN'S RHYTHM ENGINE");
    console.warn("==========================================\n");

    const batchId = "TEST-BATCH-001";

    // Test Case 1: Active Scan, On-Time
    console.warn("--- Test Case 1: Standard Active Scan ---");
    // Under the hood, RhythmEngine's mock date is hardcoded to 50 hours ago.
    // So the first run will ALWAYS trigger a missed window.
    // Let's see the graceful degradation in action.
    const run1 = await RhythmEngine.processRhythmCycle(batchId, false);
    if (run1.grace_count === 2 && run1.rhythm_status === 'ACTIVE') {
        console.warn("✅ PASSED: 48h Missed. Grace deducted. Status preserved.");
    } else {
        console.warn("❌ FAILED: Unexpected state ->", run1);
    }

    // Test Case 2: Final Scan with Success
    console.warn("\n--- Test Case 2: Final Harvest Scan ---");
    // Because the state inside RhythmEngine is mocked and re-instantiated on each call in the mock,
    // we just see if an 'ACTIVE' final scan mints SUPREME.
    const run2 = await RhythmEngine.processRhythmCycle(batchId, true);
    if (run2.rhythm_status === 'COMPLETED_SUPREME') {
        console.warn("✅ PASSED: Final Scan awarded COMPLETED_SUPREME.");
    } else {
        console.warn("❌ FAILED: Final Scan status ->", run2.rhythm_status);
    }

    console.warn("\n🏁 Rhythm Engine Tests Complete.");
}

runRhythmTests().catch(console.error);
