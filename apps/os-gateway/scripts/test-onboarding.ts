const fetch = require('node-fetch');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

async function verifyOnboarding() {
    console.warn("🚀 Verifying Farmer Onboarding API...");

    const payload = {
        name: "Test Farmer 2",
        phone: "9123456780",
        language: "telugu",
        crops: ["Tomato", "Citrus"],
        plot_boundary: [
            { lat: 14.60, lng: 77.80 },
            { lat: 14.61, lng: 77.80 },
            { lat: 14.61, lng: 77.81 },
            { lat: 14.60, lng: 77.81 }
        ],
        experience: "5 years of natural farming"
    };

    try {
        // We can't hit localhost:3000 easily if it's not running, 
        // but we can test the insertion logic by simulating the API logic if needed.
        // For now, let's try to hit the local server.
        const response = await fetch('http://localhost:3000/api/onboard', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            const data = await response.json();
            console.warn("✅ Onboarding Success!");
            console.warn("Registered Farmer ID:", data.farmer_id);
        } else {
            const err = await response.json();
            console.error(`❌ API Error: ${response.status}`, err.error);
        }
    } catch (err) {
        console.error("❌ Could not connect to API:", err.message);
        console.warn("Tip: Start the dev server with 'npm run dev' to test live.");
    }
}

verifyOnboarding();
