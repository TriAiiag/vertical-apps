const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

// Load .env.local
dotenv.config({ path: path.join(__dirname, '../.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
    console.error('Missing Supabase credentials in .env.local');
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function setupStorage() {
    console.warn('--- Initializing Supabase Storage Buckets ---');
    
    const buckets = [
        { name: 'scouting_logs', public: false },
        { name: 'purity_records', public: true }
    ];

    for (const bucket of buckets) {
        console.warn(`Checking bucket: ${bucket.name}...`);
        const { data, error } = await supabase.storage.getBucket(bucket.name);
        
        if (error && error.message.includes('not found')) {
            console.warn(`Creating bucket: ${bucket.name}...`);
            const { error: createError } = await supabase.storage.createBucket(bucket.name, {
                public: bucket.public,
                allowedMimeTypes: ['image/jpeg', 'image/png', 'video/mp4'],
                fileSizeLimit: 52428800 // 50MB
            });
            if (createError) {
                console.error(`Failed to create ${bucket.name}:`, createError.message);
            } else {
                console.warn(`✅ ${bucket.name} created.`);
            }
        } else if (error) {
            console.error(`Error checking ${bucket.name}:`, error.message);
        } else {
            console.warn(`✅ ${bucket.name} already exists.`);
        }
    }
}

setupStorage();
