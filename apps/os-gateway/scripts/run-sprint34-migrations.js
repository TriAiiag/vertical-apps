const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, "../.env.local") });
require('dotenv').config({ path: path.join(__dirname, "../.env.development.local") });

async function runSprintMigrations() {
    console.warn("🚀 Starting Sprint 3 & 4 Migrations");
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const sqlDir = path.join(__dirname, "../../../claude files/earth");
    const sqlFiles = [
        '10.0_create_arbiter_decisions.sql',
        '11.0_purge_chemical_schema.sql'
    ];

    for (const file of sqlFiles) {
        console.warn(`\n⏳ Processing: ${file}`);
        const filePath = path.join(sqlDir, file);
        if (!fs.existsSync(filePath)) {
            console.error(`❌ File not found: ${filePath}`);
            continue;
        }

        const sql = fs.readFileSync(filePath, 'utf8');
        const { error } = await supabase.rpc('exec_sql', { sql });
        
        if (error) {
            console.error(`❌ Error in ${file}:`, error.message);
            console.warn("\nIf 'exec_sql' RPC is missing, please run the SQL manually in the Supabase Dashboard SQL Editor.");
        } else {
            console.warn(`✅ ${file} applied successfully.`);
        }
    }
    console.warn("\n🏁 Migrations script complete.");
}

runSprintMigrations();
