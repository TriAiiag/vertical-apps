const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

async function runMigrations() {
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const file = '12.1_fix_arbiter_decisions_id_type.sql';
    console.warn(`🚀 Running migration: ${file}`);
    
    try {
        const sql = fs.readFileSync(path.join(__dirname, 'sql', file), 'utf8');
        
        // Use RPC exec_sql if available
        const { error } = await supabase.rpc('exec_sql', { sql });
        
        if (error) {
            console.error(`❌ Error in ${file}:`, error.message);
            console.warn("\n-----------------------------------");
            console.warn("SQL CONTENT FOR MANUAL RUN:");
            console.warn(sql);
            console.warn("-----------------------------------\n");
            process.exit(1);
        } else {
            console.warn(`✅ ${file} applied successfully.`);
        }
    } catch (err) {
        console.error(`❌ Critical failure:`, err.message);
        process.exit(1);
    }
}

runMigrations();
