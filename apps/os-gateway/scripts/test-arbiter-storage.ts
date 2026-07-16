import fs from 'fs';
import path from 'path';

async function testArbiterStorage() {
    // We'll test against the local server (need to run it first)
    const baseUrl = "http://localhost:3000";
    const imagePath = "C:/Users/srami/TriAiiag_Jayeon_oS/apps/os-gateway/IMG20260221083636.jpg";
    
    console.warn("\n--- Testing Arbiter Storage Integration (Local) ---");
    const imageBase64 = fs.readFileSync(imagePath, { encoding: 'base64' });
    
    const payload = {
        images: [imageBase64],
        lat: 14.6819,
        lng: 77.6006,
        crop_name: "White Brinjal",
        farmer_profile: { 
            farmer_id: "77777777-7777-7777-7777-777777777777", // Valid UUID for test
            market: "IN_smallholder",
            language: "en"
        }
    };

    try {
        const res = await fetch(`${baseUrl}/api/arbiter`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        
        const data = await res.json();
        console.warn("Status:", res.status);
        console.warn("Final Diagnosis:", data.final_diagnosis);
        console.warn("Scouting Images in Response:", data.vision_metrics?.scouting_images || "Not found (Optional)");
        
        if (res.status === 200) {
            console.warn("✅ PASS: Arbiter returned 200.");
        } else {
            console.warn("❌ FAIL: Arbiter returned", res.status);
            console.warn("Error details:", data);
        }
    } catch (err) {
        console.error("❌ Connection failed. Is the local server running?", err.message);
    }
}

testArbiterStorage();
