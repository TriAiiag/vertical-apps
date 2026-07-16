/**
 * KB CORRUPTION CHECK & CLEAR
 *
 * Checks if the intelligence_vault contains Jayeone "healing voice" words
 * (like "stamina", "traveling visitors") which indicate corrupted pre-patch storage.
 */

import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.join(process.cwd(), 'apps/os-gateway/.env.local') });
dotenv.config({ path: path.join(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function main() {
    console.warn('--- KB Corruption Check ---');

    // 1. Check for corrupted terms
    const corruptedTerms = ['stamina', 'traveling visitors', 'weakened foundation'];
    
    console.warn('Scanning for corrupted terms in raw_text column...');
    
    const { data: records, error: fetchError } = await supabase
        .from('knowledge_vault')
        .select('id, raw_text')
        .limit(20);

    if (fetchError) {
        console.error('Fetch error:', fetchError);
        process.exit(1);
    }

    let isCorrupted = false;
    for (const record of records || []) {
        const text = (record.raw_text || '').toLowerCase();
        if (corruptedTerms.some(term => text.includes(term))) {
            console.warn(`[!] Found corruption in record ${record.id}: "${record.raw_text.substring(0, 50)}..."`);
            isCorrupted = true;
        }
    }

    if (!isCorrupted) {
        console.warn('✓ No corruption detected in the sampled records.');
        console.warn('Scanning entire vault for count...');
        
        let foundAny = false;
        for (const term of corruptedTerms) {
            const { count, error } = await supabase
                .from('knowledge_vault')
                .select('*', { count: 'exact', head: true })
                .ilike('raw_text', `%${term}%`);
                
            if (count && count > 0) {
                console.warn(`[!] Total records containing "${term}": ${count}`);
                foundAny = true;
            }
        }
        
        if (!foundAny) {
            console.warn('✓ Complete vault scan clean.');
            return;
        }
    }

    // 2. Clear corrupted records
    console.warn('Clearing corrupted pre-patch records...');
    
    // We keep records starting with our new versions
    const { data: deleted, error: deleteError } = await supabase
        .from('knowledge_vault')
        .delete()
        .not('model_used', 'in', '("phytochem_db_v1", "local_wisdom_v1", "companion_logic_v1")')
        .lt('created_at', new Date().toISOString());

    if (deleteError) {
        console.error('Delete error:', deleteError);
        process.exit(1);
    }

    console.warn('✓ Corrupted records cleared.');
}

main().catch(err => {
    console.error('Check failed:', err);
    process.exit(1);
});
