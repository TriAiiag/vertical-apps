const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../.env.local") });

async function runMigration() {
    const filename = process.argv[2];
    if (!filename) {
        console.error("Please provide a filename.");
        process.exit(1);
    }

    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    console.warn(`🚀 Running migration: ${filename}`);
    
    try {
        const sql = fs.readFileSync(path.join(__dirname, 'sql', filename), 'utf8');
        
        // Use RPC exec_sql if available
        const { error } = await supabase.rpc('exec_sql', { sql: sql });
        
        if (error) {
            console.error(`❌ Error in ${filename}:`, error.message);
            process.exit(1);
        } else {
            console.warn(`✅ ${filename} applied successfully.`);
        }
    } catch (err) {
        console.error(`❌ Critical failure:`, err.message);
        process.exit(1);
    }
}

runMigration();
