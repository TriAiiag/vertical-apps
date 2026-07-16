const { createClient } = require("@supabase/supabase-js");
const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    process.env.SUPABASE_SERVICE_ROLE_KEY || ""
);

async function seedTestFollowup() {
    console.warn("🌱 Seeding test detection for followup...");

    // 1. Get a customer ID (Kranthi or any)
    const { data: customer } = await supabase
        .from('customers')
        .select('id')
        .limit(1)
        .single();

    if (!customer) {
        console.error("❌ No customers found. Run setup_n1_n3.js first.");
        return;
    }

    // 2. Insert detection dated 3 days ago
    const threeDaysAgo = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
    
    const { data, error } = await supabase.from('disease_detections').insert([{
        farmer_id: customer.id,
        crop: "Tomato",
        disease: "Early Blight",
        disease_te: "ముందస్తు తెగులు",
        confidence: 90,
        remedy: { immediate: "Neem Oil Spray" },
        model_used: "gemini-1.5-flash",
        followup_status: "pending",
        created_at: threeDaysAgo
    }]).select();

    if (error) {
        console.error("❌ Error seeding detection:", error.message);
    } else {
        console.warn("✅ Seeded detection ID:", data[0].id);
        console.warn("⏰ Set created_at to:", threeDaysAgo);
    }
}

seedTestFollowup();
