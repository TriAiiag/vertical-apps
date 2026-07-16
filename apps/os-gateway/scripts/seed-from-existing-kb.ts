/**
 * SEED FROM EXISTING KB — v2
 *
 * Uses the auto-switching embedding layer.
 * Whatever model is available on the API key gets used automatically.
 * Model provenance (name + dimensions + quality) stored with every record.
 */

import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import { embed, getActiveEmbeddingSpec } from '../src/lib/ai/embeddings.ts';

dotenv.config({ path: path.join(process.cwd(), 'apps/os-gateway/.env.local') });
dotenv.config({ path: path.join(process.cwd(), 'apps/os-gateway/.env.development.local') });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

const PHYTOCHEM_ENTRIES = [
    {
        name: 'neem_oil',
        text: 'Remedy: neem_oil. Active compounds: Azadirachtin, Nimbin, Nimbidin, Salannin. ' +
              'Mechanisms: Disrupts insect ecdysone hormone receptors — prevents larval molting. ' +
              'Antifeedant — insects stop eating treated surfaces. Oviposition deterrent. ' +
              'Broad-spectrum antifungal via membrane disruption. ' +
              'Effective against: stem borer, aphid, whitefly, thrips, leaf miner, powdery mildew, early blight. ' +
              'Fails when: UV degrades within 8 hours, pH above 8.5, temp above 40C during mixing. ' +
              'Apply at dusk or dawn in tropical heat. Synergistic with: garlic_extract, soap_solution.'
    },
    {
        name: 'garlic_extract',
        text: 'Remedy: garlic_extract. Active compounds: Allicin, Diallyl disulfide, Diallyl trisulfide, Ajoene. ' +
              'Mechanisms: Allicin disrupts fungal cell membrane ergosterol synthesis. ' +
              'Sulfur volatiles repel soft-bodied insects via direct contact toxicity. ' +
              'Inhibits spore germination in fungal pathogens. ' +
              'Effective against: aphid, spider mite, powdery mildew, downy mildew, bacterial leaf spot. ' +
              'Fails when: boiled (destroys allicin), stored beyond 48 hours, over-diluted below 1%. ' +
              'Prepare fresh daily above 35C. Synergistic with: neem_oil, chilli_extract.'
    },
    {
        name: 'jeevamrutha',
        text: 'Remedy: jeevamrutha (Jeevamrit). Compounds: Lactobacillus spp., beneficial fungi spores, ' +
              'cytokinin-like compounds, nitrogen fractions, micronutrients. ' +
              'Mechanisms: Introduces beneficial microorganisms — competing microflora suppresses pathogenic fungi. ' +
              'Cow urine cytokinin-analogs stimulate plant immune response. ' +
              'Effective against: soil fungi, root rot, general plant stress, nutrient deficiency. ' +
              'Ineffective against: fast-spreading viral diseases, severe acute fungal infection. ' +
              'Fails when: under-fermented below 48 hours, over-fermented beyond 10 days, ' +
              'chlorinated water kills live cultures, applied in direct sunlight. ' +
              'Synergistic with: panchagavya, dashparni_extract.'
    }
];

const PRESCRIPTION_ENTRIES = [
    { key: 'yellow_leaf_center',       q: 'What to do when leaves yellow at the center?',              text: 'Visual signal: Yellowing at the heart of the leaf. Diagnosis: Microbial deficiency in soil. Remedy: Apply Jeevamrit solution to root zone immediately. Formulation: Jeevamrit.' },
    { key: 'white_spots_surface',      q: 'What causes white powdery spots on leaves?',                text: 'Visual signal: Powdery white spots on leaf surface. Diagnosis: Powdery mildew (fungal — Erysiphe spp.). Remedy: Mist with Milk-Turmeric solution (1:9) or Sonthastra. Lactic acid disrupts fungal spore germination. Formulation: Sonthastra.' },
    { key: 'wilted_tip',               q: 'What causes drooping wilted leaf tips?',                    text: 'Visual signal: Drooping or wilted tips. Diagnosis: Check soil moisture — if damp, root rot likely (Pythium or Fusarium). Remedy: Apply Wood Ash paste to stem base. Improves drainage, raises pH against Pythium. Formulation: Ash-Water Paste.' },
    { key: 'pest_holes',               q: 'What causes small irregular holes in leaves?',              text: 'Visual signal: Small irregular holes in leaves. Diagnosis: Chewing insect damage (caterpillars, beetles). Remedy: Apply Dashparni Extract as contact repellent. Contains Azadirachtin and terpene compounds. Formulation: Dashparni Extract.' },
    { key: 'aphid_cluster',            q: 'What are dense clusters of small insects on stems?',        text: 'Visual signal: Dense clusters of small soft-bodied insects on stems. Diagnosis: Aphid infestation (Aphis gossypii or Myzus persicae). Remedy: Spray diluted sour buttermilk (1:5) or Neem oil at 0.5%. Azadirachtin disrupts aphid molting. Formulation: Neem Oil.' },
    { key: 'rust_orange_pustules',     q: 'What causes orange powdery pustules on leaves?',            text: 'Visual signal: Orange powdery pustules on leaf surfaces. Diagnosis: Rust fungus (Puccinia spp.). Remedy: Remove infected leaves. Apply Sonthastra (ginger-garlic extract). Zingerone inhibits Puccinia spore germination. Formulation: Sonthastra.' },
    { key: 'early_blight_concentric',  q: 'What are dark spots with concentric rings on leaves?',      text: 'Visual signal: Dark spots with concentric rings (target pattern). Diagnosis: Alternaria early blight. Remedy: Remove lower foliage — stops soil-splash infection. Apply Dashparni Extract. Improve air circulation. Formulation: Dashparni Extract.' },
    { key: 'late_blight_water_soaked', q: 'What causes large water-soaked brown patches?',             text: 'Visual signal: Large water-soaked patches turning dark brown rapidly. Diagnosis: Late blight — Phytophthora infestans. URGENT. Remedy: Apply heavy-dose Dashparni Extract immediately. Isolate plant. Remove infected tissue. Spreads within hours in humid conditions. Formulation: Dashparni Extract Heavy Dose.' },
    { key: 'mosaic_virus_mottling',    q: 'What causes mottled yellow-green patterns on leaves?',      text: 'Visual signal: Mottled yellow and green mosaic patterns. Diagnosis: Viral mosaic (TMV, CMV — aphid-transmitted). Remedy: Control aphid vectors with Neem oil. Remove and destroy infected plants — no cure for viral infection. Formulation: Neem Oil (carrier control).' },
    { key: 'bacterial_wilt',           q: 'Why does a plant wilt suddenly while still green?',         text: 'Visual signal: Sudden complete wilting while plant remains green. Diagnosis: Bacterial wilt — Ralstonia solanacearum. URGENT — highly contagious. Remedy: Remove entire plant immediately. Do not compost. Drench soil with wood ash solution. Formulation: Protective isolation + Wood Ash.' },
    { key: 'fusarium_vessel_browning', q: 'What causes yellowing on only one side of a stem?',         text: 'Visual signal: Yellowing progressing up one side of stem (asymmetric). Diagnosis: Fusarium wilt — vascular blockage. Remedy: Improve drainage. Apply Trichoderma viride as soil drench — outcompetes Fusarium in root zone. Formulation: Trichoderma Solution.' },
    { key: 'calcium_deficiency',       q: 'What causes dark sunken spots at the bottom of fruit?',    text: 'Visual signal: Dark sunken spots at fruit bottom (blossom end rot). Diagnosis: Calcium deficiency — disrupted cell wall integrity. Remedy: Apply eggshell tea or WCAP. Ensure consistent irrigation for steady calcium uptake. Formulation: WCAP.' },
    { key: 'magnesium_deficiency',     q: 'What causes yellowing between veins on older leaves?',      text: 'Visual signal: Interveinal chlorosis on older leaves. Diagnosis: Magnesium deficiency (required for chlorophyll synthesis). Remedy: Spray Epsom salt (MgSO4 at 2g/L). Apply rich compost. Formulation: Compost Tea.' },
    { key: 'heat_stress',              q: 'Why do leaves droop in midday and recover at night?',       text: 'Visual signal: Leaves drooping at midday, recovering at night. Diagnosis: Heat stress — ABIOTIC, not a pathogen. Do NOT spray any pesticide or fungicide. Remedy: Provide shade. Irrigate only before 6AM or after 7PM. Apply straw mulch. Formulation: Straw Mulch.' },
    { key: 'powdery_mildew_cucurbits', q: 'What causes white flour-like dust on cucurbit leaves?',     text: 'Visual signal: White flour-like dust on squash or cucumber leaves. Diagnosis: Powdery mildew (Podosphaera xanthii). Remedy: Spray 40% milk / 60% water in sunlight. Lactic acid bacteria produce fungicidal compounds on UV contact. Formulation: Milk Spray.' },
    { key: 'spider_mite_webbing',      q: 'What causes silvery webbing on leaf undersides?',           text: 'Visual signal: Fine silvery webbing on leaf undersides. Diagnosis: Spider mite (Tetranychus urticae) — thrives in hot dry conditions. Remedy: Increase humidity. Spray cold water forcefully on leaf undersides. Formulation: Water Mist.' },
    { key: 'whitefly_cloud',           q: 'What are tiny white insects that rise when leaves disturbed?', text: 'Visual signal: Cloud of tiny white insects when leaves disturbed. Diagnosis: Whitefly infestation (Bemisia tabaci). Remedy: Deploy yellow sticky traps. Apply Dashparni Extract at dusk. Formulation: Dashparni Extract.' },
    { key: 'nematode_root_knots',      q: 'What causes swollen knobby roots and stunted growth?',      text: 'Visual signal: Swollen knobby galls on roots, plant stunted. Diagnosis: Root-knot nematode (Meloidogyne spp.). Remedy: Intercrop with French Marigold (Tagetes patula) — root exudates are nematicidal. Apply Castor cake to soil. Formulation: Marigold Intercrop.' },
    { key: 'iron_chlorosis',           q: 'What causes bright yellow young leaves with green veins?',  text: 'Visual signal: Bright yellow leaves with green veins on young tissue. Diagnosis: Iron chlorosis — Fe2+ unavailable due to high soil pH. Remedy: Lower pH with citrus peel water. Apply chelated iron (Fe-EDTA) as foliar. Formulation: Citrus Water.' },
    { key: 'nitrogen_deficiency',      q: 'What causes pale yellow lower leaves and stunted growth?',  text: 'Visual signal: Pale yellow lower leaves progressing upward, stunted. Diagnosis: Nitrogen deficiency — mobile nutrient, moves from old to new growth. Remedy: Apply Jeevamrit foliar spray and root drench. Intercrop with legumes. Formulation: Jeevamrit.' }
];

const COMPANION_ENTRIES = [
    { crop: 'Tomato',  companion: 'Marigold', text: 'Companion planting: Tomato + Marigold (Tagetes patula). Type: repellent. Marigold root exudates (alpha-terthienyl) are nematicidal — suppresses root-knot nematode. Also repels whitefly via volatile terpene emission. Plant border rows around Tomato plot.' },
    { crop: 'Chili',   companion: 'Maize',   text: 'Companion planting: Chili + Maize. Type: trap crop. Aphids (Aphis gossypii) preferentially colonise Maize over Chili. Maize acts as sacrificial border — monitor and destroy aphid-infested Maize stems early.' },
    { crop: 'Carrot',  companion: 'Leek',    text: 'Companion planting: Carrot + Leek. Type: mutual repellent. Leek sulfur compounds (allyl sulfides) confuse carrot fly olfactory system. Carrot volatile (carotol) repels leek moth. Both share nutrients via mycorrhizal networks.' },
    { crop: 'Spinach', companion: 'Mustard', text: 'Companion planting: Spinach + Mustard. Type: trap crop. Mustard highly attractive to leaf miners (Liriomyza spp.) — they oviposit on Mustard before Spinach. Destroy Mustard plants when leaf miner damage appears.' }
];

async function seedEntries(
    entries: Array<{ text: string; [key: string]: any }>,
    makeRecord: (entry: any, result: Awaited<ReturnType<typeof embed>>) => object,
    label: string
) {
    console.warn(`\n── Seeding ${label} ──────────────────────────────────`);

    for (const entry of entries) {
        try {
            const result = await embed(entry.text);

            const { error } = await supabase
                .from('knowledge_vault')
                .upsert({
                    ...makeRecord(entry, result),
                    embedding:            result.vector,
                    embedding_model:      result.model,
                    embedding_dimensions: result.dimensions,
                    embedding_quality:    result.quality
                }, { onConflict: 'prompt' });

            if (error) throw error;
            console.warn(`  ✓ ${entry.name || entry.key || entry.crop}`);

        } catch (err) {
            console.error(`  ✗ ${entry.name || entry.key || entry.crop}:`, err);
        }

        await delay(400);
    }
}

async function main() {
    console.warn('╔════════════════════════════════════════════════════════╗');
    console.warn('║  JayeoneOS KB Seeder v2 — auto-switching embeddings   ║');
    console.warn('╚════════════════════════════════════════════════════════╝\n');

    const spec = await getActiveEmbeddingSpec();
    console.warn(`Active model : ${spec.id}`);
    console.warn(`Dimensions   : ${spec.dimensions}D`);
    console.warn(`Quality      : ${spec.quality}/10`);
    console.warn(`Note         : ${spec.notes}\n`);

    await seedEntries(
        PHYTOCHEM_ENTRIES,
        (e, r) => ({ topic: e.name, prompt: `How does ${e.name} work as a natural remedy?`, response: e.text, raw_text: e.text, domain: 'crop', source_type: 'phytochem_db_v1', confidence: 0.97, gold_label: true, language: 'en' }),
        'PHYTOCHEM_DB (3 entries)'
    );

    await seedEntries(
        PRESCRIPTION_ENTRIES,
        (e, r) => ({ topic: e.key, prompt: e.q, response: e.text, raw_text: e.text, domain: 'crop', source_type: 'local_wisdom_v1', confidence: 0.92, gold_label: true, language: 'en' }),
        'PRESCRIPTIONS (20 entries)'
    );

    await seedEntries(
        COMPANION_ENTRIES,
        (e, r) => ({ topic: `${e.crop} + ${e.companion}`, prompt: `What should I plant alongside ${e.crop} for pest control?`, response: e.text, raw_text: e.text, domain: 'crop', source_type: 'companion_logic_v1', crop_name: e.crop, confidence: 0.90, gold_label: true, language: 'en' }),
        'COMPANION PLANTING (4 entries)'
    );

    const { data } = await supabase
        .from('knowledge_vault')
        .select('id')
        .not('embedding', 'is', null);

    console.warn('\n✅ Done.');
    console.warn(`   Records with embeddings: ${data?.length || 0}`);
    console.warn(`   Model used: ${spec.id} (${spec.dimensions}D)`);
    console.warn('\n   Verify: SELECT * FROM embedding_model_audit;');
    console.warn('   Next: KCC data from data.gov.in → seed-kcc-vault.ts');
}

main().catch(err => { console.error(err); process.exit(1); });
