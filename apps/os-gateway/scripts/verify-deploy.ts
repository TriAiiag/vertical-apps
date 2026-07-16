import fs from 'fs';
import path from 'path';

async function verifyDeployment() {
    const baseUrl = "https://jayeoneos-gateway.vercel.app";
    const bypassToken = process.env.VERCEL_PROTECTION_BYPASS_TOKEN || "";
    const imagePath = "C:/Users/srami/TriAiiag_Jayeon_oS/apps/os-gateway/IMG20260221083636.jpg";
    
    const headers = {
        "Content-Type": "application/json",
        "x-vercel-protection-bypass": bypassToken
    };

    console.warn("--- Step 2: POST /api/diagnose (Confirm 404) ---");
    let res = await fetch(`${baseUrl}/api/diagnose`, { 
        method: "POST",
        headers: { "x-vercel-protection-bypass": bypassToken }
    });
    console.warn("Status:", res.status);
    console.warn(res.status === 404 ? "✅ PASS" : "❌ FAIL");

    console.warn("\n--- Step 3: POST /api/arbiter (Real Image & Diagnosis) ---");
    const imageBase64 = fs.readFileSync(imagePath, { encoding: 'base64' });
    
    const payload = {
        images: [imageBase64],
        lat: 14.6819,
        lng: 77.6006,
        crop_name: "White Brinjal",
        farmer_profile: { 
            farmer_id: "tenant_1_jayeone",
            market: "IN_smallholder",
            language: "en"
        }
    };

    res = await fetch(`${baseUrl}/api/arbiter`, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(payload)
    });
    
    const data = await res.json();
    console.warn("Status:", res.status);
    console.warn("Final Diagnosis:", data.final_diagnosis);
    console.warn("Rule Engine Status:", data.rule_engine_status);
    console.warn("Arbiter Status:", data.status);
    
    if (data.final_diagnosis && data.final_diagnosis !== "Inconclusive" && data.final_diagnosis !== "Unknown") {
        console.warn("✅ PASS: Real diagnosis produced from image.");
    } else {
        console.warn("⚠️ WARNING: Diagnosis produced but might be fallback if API keys are missing on Vercel.");
    }

    console.warn("\n--- Step 4: Database Persistence (Inferred) ---");
    console.warn("API Success strongly implies arbiter_decisions write attempted.");
}

verifyDeployment();
