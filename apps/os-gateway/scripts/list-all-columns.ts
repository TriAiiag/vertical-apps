import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function listAllColumns() {
    console.warn('Listing all columns in knowledge_vault via RPC...');
    // We can't use rpc for arbitrary sql usually, but let's try to find an existing one
    // or just use the Data API to probe.
    
    // I'll try to insert a dummy row with an intentional error to see the columns in the error message?
    // No, better just check common names.
    const columns = ['topic', 'raw_text', 'prompt', 'response', 'domain', 'source_type', 'embedding'];
    const results: any = {};
    for (const c of columns) {
        const { error } = await supabase.from('knowledge_vault').select(c).limit(1);
        results[c] = !error;
    }
    console.warn('Column presence:', results);
}

listAllColumns();
