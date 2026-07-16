const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

async function checkVaultSchema() {
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || "",
        process.env.SUPABASE_SERVICE_ROLE_KEY || ""
    );

    // Get column names for knowledge_vault
    const { data: cols, error: colError } = await supabase.rpc('exec_sql', { 
        sql: "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'knowledge_vault';" 
    });

    if (colError) {
        console.error("Error fetching columns:", colError.message);
        // Fallback: simple select to see keys
        const { data, error } = await supabase.from('knowledge_vault').select('*').limit(1).single();
        if (data) {
            console.warn("Vault keys:", Object.keys(data));
        } else {
            console.warn("Vault is empty or inaccessible.");
        }
    } else {
        cols.forEach(c => console.warn(`- ${c.column_name} (${c.data_type})`));
    }
}

checkVaultSchema();
