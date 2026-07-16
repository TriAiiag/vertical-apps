const { createClient } = require('@supabase/supabase-js');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const dotenv = require('dotenv');
const path = require('path');
const { PHYTOCHEM_DB } = require('../src/lib/ai/phytochem-db');

dotenv.config({ path: path.join(__dirname, "../.env.local") });
dotenv.config({ path: path.join(__dirname, "../.env.development.local") });

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function seedFarmerKnowledge() {
    console.warn("🚀 Starting Personalized Knowledge Seeding...");

    // 1. Fetch Farmers
    const { data: farmers, error: farmerError } = await supabase.from('farmers').select('id, name, crops, lat, lng');
    if (farmerError) {
        console.error("Error fetching farmers:", farmerError.message);
        return;
    }

    if (!farmers || farmers.length === 0) {
        console.warn("⚠️ No farmers found to seed.");
        return;
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    for (const farmer of farmers) {
        console.warn(`\n👤 Seeding wisdom for ${farmer.name}...`);
        const crops = farmer.crops || [];

        for (const crop of crops) {
            console.warn(`   🌿 Curating ${crop} Restoration Protocol...`);

            const prompt = `
                You are a Vrikshayurveda and ZBNF expert. 
                Farmer: ${farmer.name}
                Crop: ${crop}
                Location: Lat ${farmer.lat}, Lng ${farmer.lng}
                
                Available Natural Materials: ${Object.keys(PHYTOCHEM_DB).join(', ')}
                
                Generate a 3-paragraph "Ancient Wisdom" restoration protocol for this specific crop. 
                Paragraph 1: Spiritual/Historical context of ${crop} in natural farming.
                Paragraph 2: Specific natural remedy preparation (using materials above) for common ${crop} ailments.
                Paragraph 3: Soil restoration tip specific to this crop's root structure.

                Respond with a JSON object:
                {
                    "topic": "${crop} Sovereign Restoration",
                    "raw_text": "...",
                    "molecular_score": 85
                }
            `;

            try {
                const result = await model.generateContent(prompt);
                const aiData = JSON.parse(result.response.text().replace(/```json|```/g, '').trim());

                // Insert into knowledge_vault
                const { error: vaultError } = await supabase.from('knowledge_vault').insert([{
                    topic: aiData.topic,
                    raw_text: aiData.raw_text,
                    crop: crop,
                    submitted_by: farmer.id,
                    source_type: 'AI-Synthesis',
                    source_name: 'Jayeone Wisdom Engine',
                    language: 'en',
                    trust_score: 95,
                    molecular_score: aiData.molecular_score,
                    status: 'active'
                }]);

                if (vaultError) {
                    console.error(`   ❌ Failed to seed ${crop}:`, vaultError.message);
                } else {
                    console.warn(`   ✅ Seeded ${crop} Wisdom.`);
                }
            } catch (err) {
                console.error(`   ❌ Error generating ${crop} wisdom:`, err.message);
            }
        }
    }

    console.warn("\n✨ Knowledge Seeding Complete.");
}

seedFarmerKnowledge();
