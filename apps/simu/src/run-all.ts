import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env.local from the parent simu folder
dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

import { supabaseAdmin } from './lib/supabase';
import { JayeoneSimulator } from './simulation-engine';
import { runHappyPath } from './scenarios/happy_path';
import { runLowConfidenceScenario } from './scenarios/low_confidence_review';
import { runChaosScenarios } from './scenarios/chaos_engineering';

const gatewayUrl = process.env.VITE_GATEWAY_URL || 'http://localhost:3000';

async function runAllSimulations() {
    console.log('🏁 Starting Jayeone OS End-To-End Simulation Runner (CI/CD Suite)...');
    console.log(`📡 Gateway URL: ${gatewayUrl}\n`);
    
    let allPassed = true;

    // 1. Run Happy Path Scenario
    try {
        await runHappyPath(supabaseAdmin, gatewayUrl);
        console.log(`✅ Happy Path Scenario: SUCCESS\n`);
    } catch (e: any) {
        console.error(`❌ Happy Path Scenario: FAILED. Reason: ${e.message || e}\n`);
        allPassed = false;
    }

    // 2. Run Low Confidence Scenario
    try {
        await runLowConfidenceScenario(supabaseAdmin, gatewayUrl);
        console.log(`✅ Low Confidence Scenario: SUCCESS\n`);
    } catch (e: any) {
        console.error(`❌ Low Confidence Scenario: FAILED. Reason: ${e.message || e}\n`);
        allPassed = false;
    }

    // 3. Run Escrow Hold & Deterministic Time-Travel Release Scenario
    try {
        const sim = new JayeoneSimulator();
        const escrowResult = await sim.simulateEscrowTimeTravel(supabaseAdmin);
        if (escrowResult.success) {
            console.log(`✅ Escrow Time-Travel Scenario: SUCCESS. Released ${escrowResult.releasedCount} payments.\n`);
        } else {
            throw new Error(escrowResult.error || "Time-travel escrow release returned failure state.");
        }
    } catch (e: any) {
        console.error(`❌ Escrow Time-Travel Scenario: FAILED. Reason: ${e.message || e}\n`);
        allPassed = false;
    }

    // 4. Run Chaos Engineering Scenarios (Negative Testing)
    try {
        await runChaosScenarios(supabaseAdmin, gatewayUrl);
        console.log(`✅ Chaos Scenarios: SUCCESS\n`);
    } catch (e: any) {
        console.error(`❌ Chaos Scenarios: FAILED. Reason: ${e.message || e}\n`);
        allPassed = false;
    }

    if (allPassed) {
        console.log('🏆 ALL E2E SIMULATION SCENARIOS PASSED SUCCESSFULLY!');
        process.exit(0);
    } else {
        console.error('💥 E2E SIMULATION SUITE DETECTED DEFECTS/ERRORS. SEE LOG DETAILS ABOVE.');
        process.exit(1);
    }
}

runAllSimulations().catch(err => {
    console.error('Fatal crash in E2E simulation runner:', err);
    process.exit(1);
});
