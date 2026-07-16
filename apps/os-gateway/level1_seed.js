import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing Supabase credentials in .env.development.local");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const generateCustomers = () => {
    const customers = [];
    const cities = [
        ...Array(50).fill("Anantapur, AP"),
        ...Array(10).fill("Hyderabad, TG"),
        ...Array(10).fill("Bangalore, KA")
    ];

    const names = ["Rao", "Reddy", "Kumar", "Sharma", "Singh", "Patil", "Desai", "Murthy", "Iyer", "Nair", "Menon", "Babu", "Naidu", "Gowda", "Verma", "Das"];
    const firstNames = ["Arjun", "Kiran", "Vijay", "Rahul", "Sanjay", "Amit", "Raj", "Suresh", "Ramesh", "Anil", "Sunil", "Priya", "Neha", "Pooja", "Anjali", "Swati"];

    for (let i = 0; i < 70; i++) {
        const fname = firstNames[Math.floor(Math.random() * firstNames.length)];
        const lname = names[Math.floor(Math.random() * names.length)];
        customers.push({
            name: `${fname} ${lname}`,
            phone: `+91 ${Math.floor(9000000000 + Math.random() * 900000000)}`,
            city: cities[i].split(',')[1].trim() === 'TG' ? 'Hyderabad' : (cities[i].split(',')[1].trim() === 'KA' ? 'Bangalore' : 'AP'),
            area: cities[i].split(',')[0],
            status: Math.random() > 0.3 ? 'active' : 'sleeping',
            usual_order: [{ product: "Tomatoes", qty_kg: 2 }, { product: "Spinach", qty_kg: 1 }],
            last_ordered_at: new Date(Date.now() - Math.random() * 1000000000).toISOString(),
            notes: Math.random() > 0.8 ? "Prefers morning delivery" : ""
        });
    }
    return customers;
};

const baseRemedies = [
    { target: 'UREA', source: 'Gliricidia Sepium / Green Manure', rate: 0.05, reason: 'N-fixing legumes provide slow-release Nitrogen without nitrogen-burn risk.' },
    { target: 'SUPERPHOSPHATE', source: 'Bone Meal + Vinegar Ferment', rate: 0.12, reason: 'Vinegar makes phosphorus soluble; Bone meal provides calcium-phosphate structure.' },
    { target: 'POTASH', source: 'Banana Peel Ash / Wood Ash', rate: 0.08, reason: 'Ash provides high-concentration Potassium (K) required for fruit expansion.' },
    { target: 'IMIDACLOPRID', source: 'Dashaparani Ark (10-Leaf Extract)', rate: 0.9, reason: 'Multiplex of alkaloids disrupts pest nervous system without killing pollinators.' },
    { target: 'CARBOFURAN', source: 'Marigold Root Extract + Neem Cake', rate: 0.75, reason: 'Alpha-terthienyl from marigold effectively suppresses root-knot nematodes.' },
    { target: 'CHLORPYRIFOS', source: 'Agnio Astra (Chilli & Garlic Extract)', rate: 0.82, reason: 'Capsaicin and allicin create an uninhabitable environment for soil-borne pests.' },
    { target: 'COPPER OXYCHLORIDE', source: 'Sour Buttermilk Spray', rate: 0.65, reason: 'Lactic acid bacteria competitively exclude fungal pathogens on leaf surfaces.' },
    { target: 'GLYPHOSATE', source: 'High-Density Cover Cropping', rate: 0.40, reason: 'Outcompetes weeds for light and nutrients while building soil carbon.' },
    { target: 'MANCOZEB', source: 'Trichoderma Viride Drench', rate: 0.88, reason: 'Beneficial fungus parasitizes disease-causing fungi in the root zone.' },
    { target: 'ENDOSULFAN', source: 'Neem Seed Kernel Extract (NSKE 5%)', rate: 0.85, reason: 'Azadirachtin acts as a powerful antifeedant and growth disruptor.' }
];

const generatedRemedies = [];

// Expand the 10 base to 50 variations by varying crops and adding specifics
const cropsList = ['Tomato', 'Gongura', 'Spinach', 'Brinjal', 'Cucumber', 'Chilli', 'Okra', 'Bitter Gourd', 'Bottle Gourd', 'Ridge Gourd'];

for (let i = 0; i < 50; i++) {
    const base = baseRemedies[i % baseRemedies.length];
    const crop = cropsList[Math.floor(Math.random() * cropsList.length)];
    const id = `KRN-${1000 + i}`;
    
    generatedRemedies.push({
        id: id,
        chemical_target: base.target,
        localized_text: `Substitute ${base.target} with: ${base.source}. ${base.reason} Applied for ${crop}. (BioAvail: ${base.rate})`,
        region: "Anantapur, AP",
        crop: crop,
        confidence: 0.9 + (Math.random() * 0.09) // 0.90 to 0.99
    });
}

async function runSeed() {
    console.warn("Seeding Customers...");
    const customers = generateCustomers();
    const { error: custErr } = await supabase.from('customers').insert(customers);
    if (custErr) console.error("Error inserting customers:", custErr);
    else console.warn(`Successfully seeded ${customers.length} customers.`);

    console.warn("Writing to geo_aware_knowledge_vault.json...");
    const vaultPath = path.join(process.cwd(), 'geo_aware_knowledge_vault.json');
    fs.writeFileSync(vaultPath, JSON.stringify(generatedRemedies, null, 2));
    console.warn("Wrote 50 entries to " + vaultPath);

    console.warn("Seeding Database knowledge_vault...");
    const { error: knowErr } = await supabase.from('knowledge_vault').insert(
        generatedRemedies.map(r => ({
            topic: r.chemical_target,
            raw_text: r.localized_text,
            source_type: 'Farmer Wisdom',
            source_name: 'Kranthi Primary',
            language: 'English',
            crop: r.crop,
            climate_zone: 'Tropical Dry',
            submitted_by: 'Kranthi',
            status: 'verified',
            trust_score: r.confidence * 100,
            layers: { molecular_score: r.confidence * 10 }
        }))
    );
    if (knowErr) console.error("Error inserting knowledge_vault:", knowErr);
    else console.warn(`Successfully seeded ${generatedRemedies.length} entries to DB knowledge_vault.`);
    
    // Level 1.3 Update Products with mock images
    console.warn("Updating Store Products with images...");
    const placeholderVideo = "https://www.w3schools.com/html/mov_bbb.mp4";
    const placeholderImage = "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=500&q=80"; // generic farm image
    
    const { error: prodErr } = await supabase
        .from('products')
        .update({ video_url: placeholderVideo, image_url: placeholderImage })
        .is('video_url', null); // Update those without videos
        
    if (prodErr) console.error("Error updating products:", prodErr);
    else console.warn("Successfully updated product images.");
}

runSeed().then(() => process.exit(0));
