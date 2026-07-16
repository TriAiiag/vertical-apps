const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, "../.env.local") });

async function runDataLakeMigration() {
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const migrationPath = path.join(__dirname, '../../../packages/database/migrations/012_training_data_lake.sql');
    console.warn(`🚀 Reading migration from: ${migrationPath}`);

    try {
        const sql = fs.readFileSync(migrationPath, 'utf8');
        
        console.warn(`🚀 Executing migration on Supabase...`);
        const { error } = await supabase.rpc('exec_sql', { sql });
        
        if (error) {
            console.error(`❌ SQL execution failed:`, error.message);
            console.warn("\nPlease copy and run this SQL query manually in your Supabase SQL Editor:\n");
            console.log(sql);
        } else {
            console.warn(`✅ Migration 012 applied successfully!`);
        }
    } catch (err) {
        console.error(`❌ Critical error executing migration:`, err.message);
    }
}

runDataLakeMigration();
