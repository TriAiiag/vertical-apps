const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

async function runMigrations() {
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const sqlFiles = [
        '8.1_create_farmers.sql',
        '8.2_update_detections.sql'
    ];

    for (const file of sqlFiles) {
        console.warn(`🚀 Running migration: ${file}`);
        const sql = fs.readFileSync(path.join(__dirname, 'sql', file), 'utf8');
        
        // Use RPC exec_sql if available
        const { error } = await supabase.rpc('exec_sql', { sql });
        
        if (error) {
            console.error(`❌ Error in ${file}:`, error.message);
            console.warn("Tip: If 'exec_sql' is missing, run this manually in Supabase SQL Editor:");
            console.warn("-----------------------------------");
            console.warn(sql);
            console.warn("-----------------------------------");
        } else {
            console.warn(`✅ ${file} applied successfully.`);
        }
    }
}

runMigrations();
