import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function verifyProductTelemetry() {
    console.warn('Verifying telemetry columns for products table...');
    const columns = ['purity_score', 'last_scan_at', 'arbiter_status', 'affected_area_pct'];
    
    for (const column of columns) {
        const { error } = await supabase
            .from('products')
            .select(column)
            .limit(1);
        
        if (error) {
            console.warn(`❌ Column ${column}: Missing (${error.message})`);
        } else {
            console.warn(`✅ Column ${column}: Present`);
        }
    }
}

verifyProductTelemetry();
