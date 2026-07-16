import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.join(__dirname, '../.env.local') });
dotenv.config({ path: path.join(__dirname, '../.env.development.local') });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function check() {
    const { data, error } = await supabase
        .from('knowledge_vault')
        .select('*')
        .limit(1);
    
    if (error) {
        console.error("Error fetching knowledge_vault:", error.message);
        return;
    }
    
    if (data && data.length > 0) {
        console.warn("Columns:", Object.keys(data[0]));
    } else {
        console.warn("No data, cannot infer columns, but let's try an intentional error to tease out columns.");
        const { error: e2 } = await supabase.from('knowledge_vault').insert({ nonexistent_col: true });
        console.warn(e2?.message || "Inserted?");
    }
}
check();
