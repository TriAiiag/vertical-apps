const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function checkStorage() {
    console.warn('--- Checking scouting_logs bucket ---');
    
    const { data, error } = await supabase.storage.from('scouting_logs').list('', {
        limit: 10,
        offset: 0,
        sortBy: { column: 'created_at', order: 'desc' },
    });

    if (error) {
        console.error('Error listing files:', error.message);
    } else {
        console.warn('Files found:', data.length);
        data.forEach(file => {
            console.warn(`- ${file.name} (Created: ${file.created_at})`);
        });
        
        if (data.length > 0) {
            console.warn('✅ PASS: Images are being stored.');
        } else {
            console.warn('❌ FAIL: No images found in bucket.');
        }
    }
}

checkStorage();
