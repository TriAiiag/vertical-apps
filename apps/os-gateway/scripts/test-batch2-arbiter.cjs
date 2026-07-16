const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

async function runTest() {
    const imagePath = "C:\\Users\\srami\\TriAiiag_Jayeon_oS\\claude files\\IMG20260221083636.jpg";
    const base64Image = fs.readFileSync(imagePath).toString('base64');

    console.warn("🚀 Testing Arbiter Batch 2 Pipeline...");
    console.warn(`Image: ${imagePath}`);

    const payload = {
        images: [base64Image],
        lat: 14.6819,
        lng: 77.6006,
        crop_name: "White Brinjal",
        farmer_profile: {
            farmer_id: "tenant_1_jayeone",
            language: "en-IN",
            ppe_availability: "mask_gloves",
            market: "IN_smallholder"
        }
    };

    try {
        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY
        );

        console.warn("Step 1: Simulating logArbiterDecision logic...");
        const mockVision = {
            detected_disease: "Healthy Leaf",
            confidence: 0.95,
            affected_area_pct: 2.5
        };
        const mockArbiterDecision = {
            final_status: "RECOMMEND",
            confidence: 0.98,
            intervention: { formulation_ref: "Jeevamrit Spray" }
        };

        const { error } = await supabase
            .from('products')
            .update({
                purity_score:       mockArbiterDecision.confidence,
                last_scan_at:       new Date().toISOString(),
                arbiter_status:     mockArbiterDecision.final_status,
                affected_area_pct:  mockVision.affected_area_pct
            })
            .eq('farmer_id', payload.farmer_profile.farmer_id)
            .ilike('name', `%${payload.crop_name}%`);

        if (error) {
            console.error("❌ Telemetry write failed:", error.message);
        } else {
            console.warn("✅ Telemetry write simulation succeeded!");
            
            const { data, error: fetchErr } = await supabase
                .from('products')
                .select('*')
                .eq('farmer_id', payload.farmer_profile.farmer_id)
                .ilike('name', `%${payload.crop_name}%`)
                .single();

            if (fetchErr) {
                console.error("❌ Verification fetch failed:", fetchErr.message);
            } else {
                console.warn("Verified Updated Row:");
                console.warn(`- Name: ${data.name}`);
                console.warn(`- Purity Score: ${data.purity_score}`);
                console.warn(`- Last Scan: ${data.last_scan_at}`);
                console.warn(`- Status: ${data.arbiter_status}`);
            }
        }

    } catch (e) {
        console.error("Critical test failure:", e);
    }
}

runTest();
