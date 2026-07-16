const fs = require('fs');
// Native fetch available in Node 18+

async function runRealTest() {
    const imagePath = "C:\\Users\\srami\\TriAiiag_Jayeon_oS\\claude files\\IMG20260221083636.jpg";
    const base64Image = fs.readFileSync(imagePath).toString('base64');

    console.warn("🚀 Running REAL Arbiter Batch 2 Pipeline Audit...");
    console.warn(`Image: ${imagePath}`);

    const payload = {
        images: [base64Image],
        lat: 14.6819,
        lng: 77.6006,
        crop_name: "White Brinjal",
        farmer_profile: {
            farmer_id: "tenant_1_jayeone",
            language: "en-IN",
            ppe_availability: "basic_gloves",
            market: "IN_smallholder"
        }
    };

    try {
        const response = await fetch('http://localhost:3000/api/arbiter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await response.json();
        console.warn("-----------------------------------");
        console.warn("ARBITER HTTP RESPONSE RECEIVED:");
        console.warn(JSON.stringify(data, null, 2));
        console.warn("-----------------------------------");

        if (response.ok) {
            console.warn("Step 1: Check required fields (proves real pipeline ran)...");
            const fieldsFound = [
                'rule_engine_status',
                'arbiter_reasoning',
                'rule_engine_safety_flags'
            ].filter(f => data[f] !== undefined);
            
            console.warn(`- Fields found: ${fieldsFound.join(', ')}`);
            if (fieldsFound.length === 3) {
                console.warn("✅ LIVE PIPELINE CONFIRMED! (Rule Engine + Claude ran)");
            } else {
                console.warn("⚠️ Some pipeline fields missing! Is Rule Engine enabled?");
            }

            console.warn("\nStep 2: Check Supabase audit log (Manual SELECT follows)...");
            console.warn("Final Status: ", data.final_status);
        } else {
            console.error("❌ Pipeline Error:", data.error || 'Unknown error');
        }

    } catch (e) {
        if (e.code === 'ECONNREFUSED') {
            console.error("❌ Local server is NOT RUNNING at http://localhost:3000!");
        } else {
            console.error("Critical failure during fetch:", e.message);
        }
    }
}

runRealTest();
