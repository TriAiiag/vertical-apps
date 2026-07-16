import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkSchema() {
    console.warn('Querying information_schema for knowledge_vault...');
    
    // We can't run raw SQL directly without an RPC. 
    // Let's check if there's any RPC that can help or try to list all tables.
    const { data, error } = await supabase
        .from('knowledge_vault')
        .select('topic, prompt, response')
        .limit(1);

    if (error) {
        console.warn('Error selecting standard columns (topic, prompt, response):', error.message);
    } else {
        console.warn('Standard columns (topic, prompt, response) exist.');
    }

    const { error: domainError } = await supabase
        .from('knowledge_vault')
        .select('domain')
        .limit(1);

    if (domainError) {
        console.warn('❌ domain column is MISSING:', domainError.message);
    } else {
        console.warn('✅ domain column exists.');
    }
}

checkSchema();
