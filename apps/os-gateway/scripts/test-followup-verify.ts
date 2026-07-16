const { createClient } = require("@supabase/supabase-js");
const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    process.env.SUPABASE_SERVICE_ROLE_KEY || ""
);

async function testFollowupCron() {
    console.warn("⏱️ Testing Followup Cron Logic...");

    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    const { data: pendingDetections, error: detectionError } = await supabase
      .from('disease_detections')
      .select(`
        id, 
        crop, 
        disease, 
        farmer_id, 
        created_at,
        customers (
          id, 
          name, 
          phone
        )
      `)
      .eq('followup_status', 'pending')
      .lt('created_at', fortyEightHoursAgo);

    if (detectionError) {
        console.error("❌ Error fetching detections:", detectionError.message);
        return;
    }

    console.warn(`🔍 Found ${pendingDetections?.length || 0} pending followups.`);

    for (const detection of (pendingDetections || [])) {
        const farmer = detection.customers;
        if (!farmer || !farmer.phone) {
            console.warn(`⚠️ skipping detection ${detection.id} - no farmer phone`);
            continue;
        }

        const nameToUse = farmer.name;
        const cropName = detection.crop;

        const messageText = 
          `${nameToUse} — ` +
          `${cropName} చికిత్స తర్వాత మొక్క ఎలా ఉంది?\n` +
          `1️⃣ మెరుగుపడింది 2️⃣ అదే ఉంది 3️⃣ తీవ్రమైంది`;

        const waLink = `https://wa.me/91${farmer.phone}?text=${encodeURIComponent(messageText)}`;

        console.warn(`✅ Generated Link for ${farmer.name}:`);
        console.warn(`🔗 ${waLink}`);

        // Update status
        const { error: updateError } = await supabase
            .from('disease_detections')
            .update({ followup_status: 'prompted' })
            .eq('id', detection.id);

        if (updateError) {
            console.error(`❌ Update failed for ${detection.id}:`, updateError.message);
        } else {
            console.warn(`✨ Marked ${detection.id} as prompted.`);
        }
    }
}

testFollowupCron();
