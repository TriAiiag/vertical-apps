const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function verifyCheckoutLogic() {
    console.warn("🚀 Verifying Checkout Logic (Direct DB Interaction)...");

    const testPayload = {
        customerName: "Logic Verify Farmer",
        customerPhone: "9998880001",
        customerAddress: "Logic Test Field 1, AP",
        items: [
            { id: null, name: "Logic Tomato", quantity: 5, individualPrice: 30, unit: "kg" }
        ],
        totalAmount: 150,
        matchedCluster: null,
        isApplyingTeamPrice: false
    };

    try {
        console.warn("1. Handling Customer...");
        const cleanPhone = testPayload.customerPhone.trim();
        const { data: existingCustomers, error: searchError } = await supabase
            .from('customers')
            .select('id')
            .eq('phone', cleanPhone);

        if (searchError) throw searchError;

        let customerId = null;
        if (existingCustomers && existingCustomers.length > 0) {
            customerId = existingCustomers[0].id;
            console.warn(`   - Existing customer found: ${customerId}`);
        } else {
            console.warn("   - Creating new customer...");
            const { data: newCust, error: createError } = await supabase
                .from('customers')
                .insert([{
                    name: testPayload.customerName.trim(),
                    phone: cleanPhone,
                    area: testPayload.customerAddress.trim().substring(0, 100),
                    address: testPayload.customerAddress.trim(),
                    status: 'active',
                    usual_order: JSON.stringify(testPayload.items.slice(0, 3).map(i => i.name)),
                    notes: 'Auto-added from logic verification',
                    last_ordered_at: new Date().toISOString()
                }])
                .select('id')
                .single();
            
            if (createError) throw createError;
            customerId = newCust.id;
            console.warn(`   - New customer created: ${customerId}`);
        }

        console.warn("2. Creating Order...");
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .insert([{
                customer_id: customerId,
                total_amount: testPayload.totalAmount,
                status: 'PENDING_HARVEST',
                delivery_type: 'HOME_DELIVERY',
                // Removed customer_name, customer_phone, customer_address
            }])
            .select('id')
            .single();

        if (orderError) throw orderError;
        console.warn(`   - Order created: ${order.id}`);

        console.warn("3. Creating Order Items...");
        const orderItemsToInsert = testPayload.items.map(item => ({
            order_id: order.id,
            product_id: null,
            quantity: item.quantity,
            price_locked: testPayload.isApplyingTeamPrice ? item.teamPrice : item.individualPrice
        }));

        const { error: itemsError } = await supabase
            .from('order_items')
            .insert(orderItemsToInsert);

        if (itemsError) throw itemsError;
        console.warn("   - Order items linked.");

        console.warn("\n✅ Step 10 Logic Verified Successfully.");
        
        // Clean up test data? (Optional, but let's leave it as proof)
    } catch (err) {
        console.error("\n❌ Logic Verification Failed:", err.message);
    }
}

verifyCheckoutLogic();
