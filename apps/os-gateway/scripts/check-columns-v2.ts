import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkColumns() {
    console.warn('Fetching columns for knowledge_vault...');
    try {
        const { data, error } = await supabase.from('knowledge_vault').select().limit(1);
        if (error) {
             // If table is empty, select * might still give error if columns are missing in PostgREST cache.
             // Try to use a query that always returns columns
             console.warn('Select failed:', error.message);
        } else {
             console.warn('Columns:', Object.keys(data[0] || {}));
        }
    } catch (e: any) {
        console.error('Error:', e.message);
    }
}

checkColumns();
