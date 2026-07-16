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

async function checkTable(tableName: string) {
    console.warn(`Checking table: ${tableName}...`);
    const { data, error } = await supabase.from(tableName).select('*').limit(1);
    if (error) {
        console.warn(`  ✗ ${tableName} error: ${error.message}`);
        return null;
    }
    const columns = Object.keys(data[0] || {});
    console.warn(`  ✓ ${tableName} columns:`, columns);
    return columns;
}

async function main() {
    console.warn('--- Supabase Vault Verification ---');
    await checkTable('intelligence_vault');
    await checkTable('knowledge_vault');
}

main();
