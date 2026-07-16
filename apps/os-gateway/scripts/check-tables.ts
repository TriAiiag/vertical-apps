const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

async function listTables() {
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || "",
        process.env.SUPABASE_SERVICE_ROLE_KEY || ""
    );

    const { data, error } = await supabase.rpc('exec_sql', { 
        sql: "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';" 
    });

    if (error) {
        console.error("Error fetching tables:", error.message);
        // Fallback: try different query or just check standard ones
        const tables = ['farmers', 'arbiter_decisions', 'customers', 'disease_detections', 'knowledge_vault', 'weekly_orders', 'pods', 'products'];
        for (const t of tables) {
            const { error: e } = await supabase.from(t).select('id').limit(1);
            if (!e) console.warn(`✅ Table exists: ${t}`);
            else console.warn(`❌ Table check failed for ${t}: ${e.message}`);
        }
    } else {
        console.warn("Tables in database:");
        data.forEach(t => console.warn(`- ${t.table_name}`));
    }
}

listTables();
