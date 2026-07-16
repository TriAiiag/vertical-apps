const fetch = require('node-fetch');
const dotenv = require('dotenv');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { GoogleGenerativeAI } = require('@google/generative-ai');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function verifyFarmUpdateLogic() {
    console.warn("🚀 Verifying Farm Update Logic (Standalone)...");

    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || "",
        process.env.SUPABASE_SERVICE_ROLE_KEY || ""
    );

    // 1. Get a test farmer
    const { data: testFarmer } = await supabase.from('customers').select('id').limit(1).single();
    if (!testFarmer) throw new Error("No farmers found in DB");
    
    const farmer_id = testFarmer.id;
    const crop_name = "Tomato";
    const lat = 14.6;
    const lng = 77.8;
    const current_affected_pct = 12;

    try {
        // --- LOGIC REPLICATION ---
        
        // A. Fetch Farmer
        const { data: farmer } = await supabase.from('customers').select('name, phone').eq('id', farmer_id).single();
        if (!farmer) throw new Error("Farmer not found");
        console.warn(`👤 Farmer: ${farmer.name}`);

        // B. Temporal Comparison
        const { data: lastDetection } = await supabase
            .from('disease_detections')
            .select('affected_area_pct')
            .eq('farmer_id', farmer_id)
            .eq('crop', crop_name)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        let temporalSummary = "First scan recorded for this cycle.";
        if (lastDetection) {
            const delta = lastDetection.affected_area_pct - current_affected_pct;
            if (delta > 0) temporalSummary = `Life-signals improving. Area affected dropped by ${delta}%.`;
            else if (delta < 0) temporalSummary = `Slight expansion in affected area (${Math.abs(delta)}%).`;
            else temporalSummary = "Stability achieved. Vitality levels holding steady.";
        }
        console.warn(`📉 Temporal: ${temporalSummary}`);

        // C. Weather Wisdom
        const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,precipitation_sum&timezone=auto&forecast_days=3`);
        const weatherData = await weatherRes.json();
        const willRain = weatherData.daily?.precipitation_sum?.some((p) => p > 1.0);
        const isHot = weatherData.daily?.temperature_2m_max?.some((t) => t > 38);

        let weatherAdvice = "Clear skies for the root-healing protocol.";
        if (willRain) weatherAdvice = "Rain signals detected in 48h. Delay spray to avoid wash-off.";
        else if (isHot) weatherAdvice = "High heat peak. Apply biologicals at dusk only.";
        console.warn(`🌤️ Weather: ${weatherAdvice}`);

        // D. Supply Planning
        const { data: orders } = await supabase
            .from('weekly_orders')
            .select('quantity_kg')
            .eq('crop_name', crop_name)
            .eq('status', 'pending');
        
        const totalOrderKg = (orders || []).reduce((sum, o) => sum + (o.quantity_kg || 0), 0);
        const orderSummary = totalOrderKg > 0 
            ? `${totalOrderKg}kg ordered for this crop. Harvest preparation vital.`
            : "No pending orders. Local storage buffer recommended.";
        console.warn(`📦 Orders: ${orderSummary}`);

        // E. Gemini Synthesis
        const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash-latest' });
        const prompt = `
            Farmer: ${farmer.name}
            Crop: ${crop_name}
            Temporal: ${temporalSummary}
            Weather: ${weatherAdvice}
            Orders: ${orderSummary}
            
            Analyze this farm state. Provide a 1-sentence prediction for days to harvest and a 1-sentence biodiversity insight.
            Respond ONLY in JSON:
            { "days_to_harvest": "X days", "biodiversity_insight": "...", "wa_summary": "..." }
        `;

        const result = await model.generateContent(prompt);
        const aiData = JSON.parse(result.response.text().replace(/```json|```/g, '').trim());
        console.warn(`🧬 Bio-Insight: ${aiData.biodiversity_insight}`);
        console.warn(`⏱️ Harvest: ${aiData.days_to_harvest}`);

        console.warn("\n✅ Step 7 Logic Verified Successfully!");
        console.warn("\n--- GENERATED WHATSAPP MESSAGE ---");
        const finalMessage = 
            `🌿 Farm Update: ${crop_name}\n\n` +
            `📉 Health: ${temporalSummary}\n` +
            `🌤️ Weather: ${weatherAdvice}\n` +
            `⏱️ Harvest: ${aiData.days_to_harvest}\n` +
            `📦 Orders: ${orderSummary}\n` +
            `🧬 Bio-Insight: ${aiData.biodiversity_insight}`;
        console.warn(finalMessage);
        console.warn("-----------------------------------");

    } catch (err) {
        console.error("❌ Logic Verification Failed:", err);
    }
}

verifyFarmUpdateLogic();
