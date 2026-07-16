import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkTables() {
    const tables = ['customers', 'pods', 'weekly_orders', 'harvest_log', 'products'];
    console.warn('Checking for farm management tables...');
    
    for (const table of tables) {
        const { error } = await supabase.from(table).select('count').limit(1);
        if (error) {
            console.warn(`❌ ${table}:`, error.message);
        } else {
            console.warn(`✅ ${table} exists.`);
        }
    }
}

checkTables();
