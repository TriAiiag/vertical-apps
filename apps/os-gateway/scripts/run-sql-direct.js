const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, "../.env.local") });

async function runSql() {
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const filePath = process.argv[2];
    if (!filePath) {
        console.error('Please specify a SQL file path (relative to apps/os-gateway).');
        process.exit(1);
    }

    console.warn(`🚀 Running SQL from: ${filePath}`);
    
    try {
        const sql = fs.readFileSync(path.resolve(__dirname, '../', filePath), 'utf8');
        const { error } = await supabase.rpc('exec_sql', { sql });
        
        if (error) {
            console.error(`❌ Error:`, error.message);
            // Fallback for direct execution if RPC fails or returns error
            console.warn("Attempting manual info...");
        } else {
            console.warn(`✅ Applied successfully.`);
        }
    } catch (err) {
        console.error(`❌ Critical failure:`, err.message);
        process.exit(1);
    }
}

runSql();
