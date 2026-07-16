const { createClient } = require('@supabase/supabase-js');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, "../.env.local") });

async function checkCols() {
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    console.warn('Checking arbiter_decisions.scouting_images...');
    const { error: err1 } = await supabase.from('arbiter_decisions').select('scouting_images').limit(1);
    if (err1) {
        console.warn('❌ scouting_images column NOT found:', err1.message);
    } else {
        console.warn('✅ scouting_images column exists.');
    }

    console.warn('Checking products.last_verified_image_path...');
    const { error: err2 } = await supabase.from('products').select('last_verified_image_path').limit(1);
    if (err2) {
        console.warn('❌ last_verified_image_path column NOT found:', err2.message);
    } else {
        console.warn('✅ last_verified_image_path column exists.');
    }
}

checkCols();
