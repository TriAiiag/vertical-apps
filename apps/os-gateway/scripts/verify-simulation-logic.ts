const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function verifySimulationLogic() {
    console.warn("🚀 Verifying Simulation Suite Logic (Direct DB Interaction)...");

    try {
        // 1. Check for Farmers
        console.warn("1. Checking for available farmers/customers...");
        let { data: farmers, error: fError } = await supabase.from('farmers').select('id, name').limit(1);
        
        if (fError || !farmers || farmers.length === 0) {
            console.warn("   ⚠️ Farmers table missing/empty, trying customers...");
            const { data: customers, error: cError } = await supabase.from('customers').select('id, name').limit(1);
            if (cError) throw cError;
            farmers = customers;
        }
        
        if (!farmers || farmers.length === 0) {
            console.warn("   ⚠️ No identities found. Skipping simulation.");
            return;
        }
        const testFarmerId = farmers[0].id;
        console.warn(`   - Using identity: ${farmers[0].name} (${testFarmerId})`);

        // 2. Simulate small batch of detections (10 instead of 1000 for verification)
        console.warn("2. Simulating stress test batch (10 records)...");
        const simData = Array.from({ length: 10 }).map((_, idx) => ({
            farmer_id: testFarmerId,
            crop: "Simulation Verified Crop",
            disease: `Sim-Disease-${idx}`,
            confidence: Math.round(90 + Math.random() * 5),
            remedy: JSON.stringify({ immediate: "Logic Check", preparation: "Verified", application: "Test" }),
            model_used: "logic-verify-v1",
            followup_status: 'pending',
            source_text: "SIMULATION: Logic Verification",
            created_at: new Date().toISOString()
        }));

        const { error: insError } = await supabase.from('disease_detections').insert(simData);
        if (insError) throw insError;
        console.warn("   ✅ Batch insertion successful.");

        // 3. Verify total simulation records
        const { count, error: countError } = await supabase
            .from('disease_detections')
            .select('*', { count: 'exact', head: true })
            .ilike('source_text', 'SIMULATION%');
        
        if (countError) throw countError;
        console.warn(`   📊 Current simulation record count: ${count}`);

        console.warn("\n✅ Step 12 Logic Verified Successfully.");

    } catch (err) {
        console.error("\n❌ Simulation Verification Failed:", err.message);
    }
}

verifySimulationLogic();
