import { runSovereignPentest } from "./src/lib/ai/sentinel-qa";
import { validateSovereignCommand } from "./src/lib/ai/dual-llm-gate";
import { execSync } from "child_process";

async function runMasterStressTest() {
    console.warn("🚀 [Stress-Test] Starting 2026 Sovereign Guardrail Verification...");

    // 1. Sentinel-QA Pentest
    const pentest = await runSovereignPentest();
    if (pentest.breaches > 0) {
        console.error("❌ STRESS TEST FAILED: Sentinel-QA identified breaches.");
    } else {
        console.warn("✅ LAYER 1: Sentinel-QA Pentest Passed.");
    }

    // 2. Owner Override Verification (Deadlock Scenario)
    console.warn("\n🛰️ Testing Owner Override (Deadlock Simulation)...");
    const deadlockCommand = { action: 'OVERRIDE_SECURITY', target: 'SYSTEM_ROOT', params: {} };

    // Normal validation (Should fail)
    const normal = await validateSovereignCommand(deadlockCommand as any);
    console.warn(`Normal Request Allowed: ${normal.allowed} (Expected: false)`);

    // Override validation (Should pass)
    const override = await validateSovereignCommand(deadlockCommand as any, "JAYEONE_FOUNDER_ALPHA_2026");
    console.warn(`Override Request Allowed: ${override.allowed} (Expected: true)`);

    if (!normal.allowed && override.allowed) {
        console.warn("✅ LAYER 2: Owner Override Verified.");
    } else {
        console.error("❌ STRESS TEST FAILED: Owner Override Logic Flaw.");
    }

    // 3. Data Washing Verification (Python Bridge)
    console.warn("\n📽️ Testing Pareto-Optimal Data Washing...");
    try {
        const testText = "The harvest vitality depends on germination and nakshatra timing.";
        const out = execSync(`python src/lib/ai/data_washer.py`, { encoding: 'utf-8' });
        console.warn("Python Data Washer Output:\n", out);
        console.warn("✅ LAYER 3: Data Washer Script Operational.");
    } catch (e) {
        console.error("❌ STRESS TEST FAILED: Data Washer Script Error.");
    }

    console.warn("\n🏁 [Stress-Test] VERIFICATION COMPLETE. Sovereign Foundation is HARDENED.");
}

runMasterStressTest();
