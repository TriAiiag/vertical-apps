import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, "../.env.local") });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkColumns() {
    const tableName = process.argv[2] || 'knowledge_vault';
    console.warn(`Checking all columns in ${tableName}...`);
    
    const { data, error } = await supabase.from(tableName).select('*').limit(1);
    
    if (error) {
        console.error('Error selecting *:', error.message);
    } else {
        console.warn('Columns found:', Object.keys(data[0] || {}));
    }
}

checkColumns();
