import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkSchema() {
    console.warn('Checking database schema...');

    // Check for geo_cache table
    const { error: geoCacheError } = await supabase
        .from('geo_cache')
        .select('id')
        .limit(1);

    if (geoCacheError) {
        console.warn('❌ geo_cache table NOT found or error:', geoCacheError.message);
    } else {
        console.warn('✅ geo_cache table exists.');
    }

    // Check for new columns in knowledge_vault
    const { data: kvColumns, error: kvError } = await supabase
        .rpc('get_embedding_column_info');

    if (kvError) {
        console.warn('❌ get_embedding_column_info RPC NOT found or error:', kvError.message);
    } else {
        console.warn('✅ get_embedding_column_info RPC exists.');
        console.warn('Current Embedding Status:', kvColumns);
    }

    // Check for match_knowledge function
    const { error: matchError } = await supabase
        .rpc('match_knowledge', {
            query_embedding: new Array(3072).fill(0),
            match_threshold: 0.5,
            match_count: 1
        });

    if (matchError && matchError.message.includes('function public.match_knowledge')) {
         console.warn('❌ match_knowledge function NOT found or error:', matchError.message);
    } else {
        console.warn('✅ match_knowledge function exists (or returned expected data error).');
    }
}

checkSchema();
