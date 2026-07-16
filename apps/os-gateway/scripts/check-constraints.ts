import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config({ path: path.join(process.cwd(), '.env.development.local') });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function check() {
    console.warn("Checking knowledge_vault constraints...");
    
    // We can't directly check constraints via Supabase JS, 
    // but we can try to insert a record without raw_text and see if it fails.
    const { error } = await supabase
        .from('knowledge_vault')
        .insert({
            topic: 'Constraint Test ' + Date.now(),
            domain: 'crop',
            source_type: 'test',
            confidence: 0,
            gold_label: false,
            language: 'en'
            // Missing raw_text deliberately
        });

    if (error) {
        if (error.message.includes('null value in column "raw_text" violates not-null constraint')) {
            console.warn("✅ CONFIRMED: raw_text has a NOT NULL constraint.");
        } else {
            console.warn("Unexpected error:", error.message);
        }
    } else {
        console.warn("⚠️ WARNING: raw_text is NULLABLE (insertion succeeded without it).");
        // Clean up
        await supabase.from('knowledge_vault').delete().match({ source_type: 'test' });
    }
}

check();
