const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');
const { PHYTOCHEM_DB } = require('../src/lib/ai/phytochem-db');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

console.warn("Checking Env:", {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ? "FOUND" : "MISSING",
    key: process.env.SUPABASE_SERVICE_ROLE_KEY ? "FOUND" : "MISSING"
});

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function seedPhytoChemRules() {
    console.warn("🧪 Starting PhytoChem Molecular Knowledge Seeding...");

    const entries = Object.entries(PHYTOCHEM_DB);
    console.warn(`📊 Found ${entries.length} core molecular profiles.`);

    for (const [key, data] of entries) {
        console.warn(`   🧬 Seeding ${key}...`);

        const { error } = await supabase.from('phytochem_rules').upsert([{
            name: key,
            compounds: data.compounds,
            mechanisms: data.mechanisms,
            effective_against: data.effective_against,
            ineffective_against: data.ineffective_against,
            optimal_concentration: data.optimal_concentration,
            failure_conditions: data.failure_conditions,
            climate_sensitivity: data.climate_sensitivity,
            synergistic_with: data.synergistic_with,
            status: 'verified',
            molecular_trust_score: 98
        }], { onConflict: 'name' });

        if (error) {
            console.error(`   ❌ Failed to seed ${key}:`, error.message);
            // Table might not exist yet? Let's check.
            if (error.message.includes('relation "phytochem_rules" does not exist')) {
               console.error("   🚨 ERROR: Table 'phytochem_rules' does not exist in Supabase! Please run the migration first.");
               return;
            }
        } else {
            console.warn(`   ✅ Seeded ${key} profile.`);
        }
    }

    console.warn("\n✨ PhytoChem Seeding Complete.");
}

seedPhytoChemRules();
