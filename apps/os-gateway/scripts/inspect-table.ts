import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function inspectTable() {
    console.warn('Inspecting knowledge_vault column type...');
    
    // Query information_schema directly
    const { data, error } = await supabase.rpc('get_embedding_column_info');
    
    if (error) {
        console.error('Error calling RPC:', error);
    } else {
        console.warn('RPC result:', data);
    }

    // Try a direct query to see the type
    const { data: cols, error: colError } = await supabase.from('knowledge_vault').select('embedding').limit(1);
    if (colError) console.error('Error selecting:', colError);
}

inspectTable();
