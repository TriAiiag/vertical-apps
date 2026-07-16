import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function verifySeeding() {
    console.warn('Verifying Knowledge Vault seeding...');
    const { count, error } = await supabase.from('knowledge_vault').select('*', { count: 'exact', head: true });
    if (error) console.error('Error counting vault:', error.message);
    else console.warn(`Total KB records: ${count}`);

    console.warn('\nChecking products table for Kranthi\'s crops...');
    const { data: products, error: prodError } = await supabase.from('products').select('name').limit(5);
    if (prodError) console.error('Error fetching products:', prodError.message);
    else console.warn('Sample products:', products.map(p => p.name));
    
    // Check audit view
    const { data: audit, error: auditError } = await supabase.from('embedding_model_audit').select('*');
    if (auditError) console.error('Error fetching audit:', auditError.message);
    else console.warn('\nEmbedding Audit:', audit);
}

verifySeeding();
