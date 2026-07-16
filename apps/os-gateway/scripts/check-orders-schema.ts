const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function checkOrdersSchema() {
    try {
        const { data, error } = await supabase
            .from('orders')
            .select('*')
            .limit(1);

        if (error) {
            console.error("Error fetching from orders:", error);
        } else {
            console.warn("Orders Schema (First Row Keys):");
            if (data && data.length > 0) {
                console.warn(Object.keys(data[0]));
            } else {
                console.warn("Table is empty.");
                // Try to get columns via a more direct way if possible, or just guess based on common patterns
            }
        }
    } catch (err) {
        console.error("Error:", err.message);
    }
}

checkOrdersSchema();
