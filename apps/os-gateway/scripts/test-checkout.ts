const fetch = require('node-fetch');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

async function testCheckout() {
    console.warn("🚀 Testing Checkout Auto-Register...");

    const testPayload = {
        customerName: "Test Auto Reg Farmer",
        customerPhone: "9998887776",
        customerAddress: "Test Plot 42, Green Belt, AP",
        items: [
            { id: "mock-tomato", name: "Tomato", quantity: 2, individualPrice: 35, unit: "kg" },
            { id: "mock-papaya", name: "Papaya", quantity: 1, individualPrice: 40, unit: "kg" }
        ],
        totalAmount: 110,
        matchedCluster: null,
        isApplyingTeamPrice: false
    };

    try {
        const response = await fetch("http://localhost:3000/api/orders/checkout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(testPayload)
        });

        const result = await response.json();
        console.warn("Result:", JSON.stringify(result, null, 2));

        if (result.success) {
            console.warn("\n✅ Checkout Success!");
            console.warn(`📦 Order ID: ${result.orderId}`);
            console.warn(`👤 Customer ID: ${result.customerId}`);
        } else {
            console.error("\n❌ Checkout Failed:", result.error);
        }
    } catch (err) {
        console.error("\n❌ Request Error:", err.message);
    }
}

testCheckout();
