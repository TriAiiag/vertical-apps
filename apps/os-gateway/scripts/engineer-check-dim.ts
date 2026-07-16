import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.join(process.cwd(), '.env') });
dotenv.config({ path: path.join(process.cwd(), 'apps/os-gateway/.env.local') });
dotenv.config({ path: path.join(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function checkDim(tableName: string) {
    console.warn(`\n--- Checking ${tableName} ---`);
    try {
        const { data, error } = await supabase.rpc('get_vector_dim', { table_name: tableName });
        
        // Fallback: Raw select if RPC doesn't exist
        const { data: rows, error: selectError } = await supabase
            .from(tableName)
            .select('embedding')
            .not('embedding', 'is', null)
            .limit(1);

        if (selectError) {
            console.warn(`  ✗ Error: ${selectError.message}`);
            return;
        }

        if (!rows || rows.length === 0) {
            console.warn(`  ! No records with embeddings found in ${tableName}.`);
            return;
        }

        const dim = (rows[0].embedding as any).length;
        console.warn(`  ✓ Actual Dimensions: ${dim}`);
    } catch (err: any) {
        console.warn(`  ✗ Failed: ${err.message}`);
    }
}

async function main() {
    await checkDim('intelligence_vault');
    await checkDim('knowledge_vault');
    await checkDim('geo_cache'); // Just in case
}

main();
