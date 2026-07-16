import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/arbiter/route';

async function testArbiterLogic() {
    const payload = {
        images: ["iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="], // 1x1 black pixel
        lat: 14.6,
        lng: 77.8,
        crop_name: "Brinjal",
        emergency_override: true
    };

    console.warn("--- Test 3: Emergency Override without Cookie ---");
    // Mock NextRequest without cookie
    const reqNoCookie = new NextRequest("http://localhost:3000/api/arbiter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });

    try {
        const resNoCookie = await POST(reqNoCookie);
        const dataNoCookie = await resNoCookie.json();
        console.warn("Rule Engine Status:", dataNoCookie.rule_engine_status);
        console.warn(dataNoCookie.rule_engine_status !== 'EMERGENCY_PROCEED' ? "✅ PASS" : "❌ FAIL");
    } catch (e) {
        console.error("Test 3 Failed with error:", e);
    }

    console.warn("\n--- Test 4: Emergency Override with Cookie ---");
    // Mock NextRequest with cookie
    const reqWithCookie = new NextRequest("http://localhost:3000/api/arbiter", {
        method: "POST",
        headers: { 
            "Content-Type": "application/json",
            "Cookie": "jayeone_admin_session=authenticated"
        },
        body: JSON.stringify(payload)
    });

    try {
        const resWithCookie = await POST(reqWithCookie);
        const dataWithCookie = await resWithCookie.json();
        console.warn("Rule Engine Status:", dataWithCookie.rule_engine_status);
        console.warn(dataWithCookie.rule_engine_status === 'EMERGENCY_PROCEED' ? "✅ PASS" : "❌ FAIL");
        
        // Check if EMERGENCY_MODE instructions were present in userMessage (Step 2)
        // Since we can't easily see the internal call to Claude, we check if it proceeded to synthesis
        console.warn("Arbiter Status:", dataWithCookie.status);
    } catch (e) {
        console.error("Test 4 Failed with error:", e);
    }
}

testArbiterLogic();
