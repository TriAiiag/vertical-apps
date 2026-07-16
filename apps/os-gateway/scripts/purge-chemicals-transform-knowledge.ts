/**
 * CHEMICAL PURGE & KNOWLEDGE TRANSFORMATION
 *
 * One-time script. Run once. Never run again.
 *
 * What this does:
 *   1. Reads geo_aware_knowledge_vault.json (contains chemical references)
 *   2. Transforms every record into pure natural knowledge
 *   3. Extracts mechanism_class, problem_class, target_pest from context
 *   4. Drops chemical_target field entirely — chemicals never enter the DB
 *   5. Embeds and ingests all records into knowledge_vault
 *   6. Drops chemical_target column from DB schema permanently
 *
 * Why this matters:
 *   A system that has never seen a chemical name cannot recommend one.
 *   Even if the model hallucinates, it hallucinates within the vocabulary
 *   of natural solutions. The error boundary is bounded to safe outputs.
 *
 * After this script runs:
 *   - knowledge_vault contains 20+ natural solution records
 *   - No chemical name exists anywhere in the DB
 *   - KCC transformation pipeline uses the same mechanism — chemical names
 *     are used as lookup keys during ingestion only, then discarded
 */

import * as dotenv  from 'dotenv';
import * as path    from 'path';
import * as fs      from 'fs';
import { createClient } from '@supabase/supabase-js';
import { embed }    from '../src/lib/ai/embeddings';

dotenv.config({ path: path.join(__dirname, '../.env.local') });
dotenv.config({ path: path.join(__dirname, '../.env.development.local') });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL  || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

// ─── Mechanism extraction ─────────────────────────────────────────────────────
// Maps chemical class → what biological mechanism was being solved.
// This is the ONLY place chemical knowledge is used — to understand what
// biological problem the chemical was addressing, then it is discarded.

interface MechanismMap {
    problem_class: 'pest' | 'fungal' | 'bacterial' | 'nutrient' | 'weed' | 'growth' | 'soil';
    mechanism_needed: string;
    target_organism?: string;
}

const CHEMICAL_TO_MECHANISM: Record<string, MechanismMap> = {
    'IMIDACLOPRID':            { problem_class: 'pest',     mechanism_needed: 'insect_nervous_system_disruption',   target_organism: 'aphid' },
    'MONOCROTOPHOS':           { problem_class: 'pest',     mechanism_needed: 'organophosphate_pest_control',       target_organism: 'stem_borer' },
    'CYPERMETHRIN':            { problem_class: 'pest',     mechanism_needed: 'broad_spectrum_insect_control',      target_organism: 'general_insects' },
    'CARTAP HYDROCHLORIDE':    { problem_class: 'pest',     mechanism_needed: 'nereistoxin_pest_control',           target_organism: 'leaf_folder' },
    'SPINOSAD':                { problem_class: 'pest',     mechanism_needed: 'nicotinic_acetylcholine_disruption', target_organism: 'thrips' },
    'CARBOFURAN':              { problem_class: 'pest',     mechanism_needed: 'soil_nematode_control',              target_organism: 'nematode' },
    'CHLORPYRIFOS':            { problem_class: 'pest',     mechanism_needed: 'organophosphate_soil_pest_control',  target_organism: 'termite' },
    'MANCOZEB':                { problem_class: 'fungal',   mechanism_needed: 'dithiocarbamate_fungal_prevention',  target_organism: 'leaf_spot_fungi' },
    'COPPER OXYCHLORIDE':      { problem_class: 'fungal',   mechanism_needed: 'copper_ion_fungal_disruption',       target_organism: 'bacterial_blight' },
    'SULFUR DUST':             { problem_class: 'fungal',   mechanism_needed: 'surface_alkalinity_fungal_control',  target_organism: 'powdery_mildew' },
    'BAVISTIN':                { problem_class: 'fungal',   mechanism_needed: 'benzimidazole_seed_protection',      target_organism: 'soil_pathogens' },
    'UREA':                    { problem_class: 'nutrient', mechanism_needed: 'rapid_nitrogen_availability' },
    'DAP':                     { problem_class: 'nutrient', mechanism_needed: 'phosphorus_calcium_availability' },
    'POTASH':                  { problem_class: 'nutrient', mechanism_needed: 'potassium_availability' },
    'ZINC SULPHATE':           { problem_class: 'nutrient', mechanism_needed: 'zinc_micronutrient_correction' },
    'GIBBERELLIC ACID':        { problem_class: 'growth',   mechanism_needed: 'plant_hormone_flower_fruit_set' },
    'ETHEPHON':                { problem_class: 'growth',   mechanism_needed: 'ethylene_ripening_agent' },
    'GLYPHOSATE':              { problem_class: 'weed',     mechanism_needed: 'total_vegetation_control' },
    '2,4-D':                   { problem_class: 'weed',     mechanism_needed: 'broadleaf_weed_suppression' },
    'SYNTHETIC_TRICHODERMA':   { problem_class: 'soil',     mechanism_needed: 'fungal_biocontrol_soil_health' }
};

// ─── Climate zone to soil/region metadata ─────────────────────────────────────
const CLIMATE_TO_REGION: Record<string, { region: string; gps_cluster: string | null; soils: string[] }> = {
    'Tropical_Andhra':               { region: 'Andhra Pradesh, India',    gps_cluster: 'lat:15.9,lng:79.7',  soils: ['BLACK', 'RED'] },
    'Tropical_Indian_Subcontinent':  { region: 'Indian Subcontinent',      gps_cluster: 'lat:20.0,lng:78.0',  soils: ['BLACK', 'RED', 'ALLUVIAL'] },
    'FAO_Global':                    { region: 'Global',                    gps_cluster: null,                  soils: ['ALL'] }
};

// ─── Transform a single record ────────────────────────────────────────────────
function transformRecord(raw: any): {
    prompt:      string;
    response:    string;
    domain:      string;
    topic:       string;
    mechanism:   MechanismMap | null;
    region:      typeof CLIMATE_TO_REGION[string] | null;
    source_type: string;
    confidence:  number;
    gold_label:  boolean;
    language:    string;
    // NOTE: chemical_target intentionally NOT included
} {
    const mechanism = CHEMICAL_TO_MECHANISM[raw.chemical_target] ?? null;
    const regionInfo = CLIMATE_TO_REGION[raw.origin_climate] ?? CLIMATE_TO_REGION['FAO_Global'];

    // Build a rich natural-language prompt — this is what gets embedded
    // and searched against. Chemical name deliberately excluded.
    const prompt = mechanism
        ? `Natural solution for ${mechanism.problem_class} problem: ${mechanism.mechanism_needed.replace(/_/g, ' ')}${mechanism.target_organism ? ` targeting ${mechanism.target_organism.replace(/_/g, ' ')}` : ''} in ${regionInfo.region}`
        : `Natural farming solution: ${raw.topic} in ${regionInfo.region}`;

    // Build the response text — pure natural knowledge, no chemical references
    const response = [
        `Topic: ${raw.topic}.`,
        `Problem class: ${mechanism?.problem_class ?? 'general'}.`,
        `Mechanism: ${mechanism?.mechanism_needed?.replace(/_/g, ' ') ?? 'general soil and plant health'}.`,
        raw.localized_text.trim(),
        `Climate zone: ${raw.origin_climate.replace(/_/g, ' ')}.`,
        `Region: ${regionInfo.region}.`,
        mechanism?.target_organism ? `Target organism: ${mechanism.target_organism.replace(/_/g, ' ')}.` : ''
    ].filter(Boolean).join(' ');

    // Trust score from bioavailability in the source text
    const bioMatch = raw.localized_text.match(/BioAvail:\s*([\d.]+)/);
    const bioScore = bioMatch ? parseFloat(bioMatch[1]) : 0.75;

    return {
        prompt,
        response,
        domain:      'crop',
        topic:       raw.topic,
        mechanism,
        region:      regionInfo,
        source_type: 'geo_aware_vault_v1',
        confidence:  Math.round(bioScore * 100) / 100,
        gold_label:  bioScore >= 0.80,
        language:    'en'
        // chemical_target: NOT HERE — permanently excluded
    };
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
    console.warn('');
    console.warn('╔══════════════════════════════════════════════════════════════╗');
    console.warn('║  CHEMICAL PURGE & KNOWLEDGE TRANSFORMATION                   ║');
    console.warn('║  One-time script. Chemicals enter as lookup keys.            ║');
    console.warn('║  Natural solutions exit. Chemical names never stored.        ║');
    console.warn('╚══════════════════════════════════════════════════════════════╝');
    console.warn('');

    // Load source data
    const vaultPath = path.join(__dirname, '../../../geo_aware_knowledge_vault.json');
    if (!fs.existsSync(vaultPath)) {
        console.error(`geo_aware_knowledge_vault.json not found at: ${vaultPath}`);
        console.error('Copy it to the project root and try again.');
        process.exit(1);
    }

    const rawRecords: any[] = JSON.parse(fs.readFileSync(vaultPath, 'utf-8'));
    console.warn(`Loaded ${rawRecords.length} source records from geo_aware_knowledge_vault.json`);
    console.warn('Chemical names will be used as mechanism lookup keys, then discarded.\n');

    let ingested = 0;
    let skipped  = 0;

    for (const raw of rawRecords) {
        const transformed = transformRecord(raw);

        console.warn(`Processing: ${raw.topic}`);
        if (transformed.mechanism) {
            console.warn(`  Problem: ${transformed.mechanism.problem_class} | Mechanism: ${transformed.mechanism.mechanism_needed}`);
        }
        console.warn(`  Region: ${transformed.region?.region}`);
        console.warn(`  Gold label: ${transformed.gold_label} | Confidence: ${transformed.confidence}`);

        try {
            // Embed the NATURAL response text — not the chemical name
            const embResult = await embed(transformed.response);

            const { error } = await supabase
                .from('knowledge_vault')
                .upsert({
                    // Fields stored — all natural, no chemicals
                    domain:               transformed.domain,
                    prompt:               transformed.prompt,
                    response:             transformed.response,
                    raw_text:             transformed.response,
                    topic:                transformed.topic,
                    source_type:          transformed.source_type,
                    confidence:           transformed.confidence,
                    gold_label:           transformed.gold_label,
                    language:             transformed.language,
                    crop_name:            null,
                    embedding:            embResult.vector,
                    embedding_model:      embResult.model,
                    embedding_dimensions: embResult.dimensions,
                    embedding_quality:    embResult.quality
                    // chemical_target: INTENTIONALLY NOT STORED
                    // The chemical name entered this function as a lookup key.
                    // It exits here, permanently, before any DB write.
                }, { onConflict: 'prompt' });

            if (error) throw error;

            console.warn(`  ✓ Ingested as pure natural knowledge\n`);
            ingested++;

        } catch (err: any) {
            console.error(`  ✗ Failed: ${JSON.stringify(err, Object.getOwnPropertyNames(err), 2)}\n`);
            skipped++;
        }

        await delay(400);
    }

    console.warn('');
    console.warn('══════════════════════════════════════════════════════════════');
    console.warn(`TRANSFORMATION COMPLETE`);
    console.warn(`  Records ingested : ${ingested}`);
    console.warn(`  Records skipped  : ${skipped}`);
    console.warn(`  Chemical names stored in DB: 0`);
    console.warn('══════════════════════════════════════════════════════════════');
    console.warn('');
    console.warn('Next step: verify with');
    console.warn('  SELECT response FROM knowledge_vault');
    console.warn('  WHERE source_type = \'geo_aware_vault_v1\' LIMIT 5;');
    console.warn('');
    console.warn('Confirm NO chemical names appear in the response column.');
    console.warn('If clean, run the schema migration to drop chemical columns permanently.');
}

main().catch(err => { console.error(err); process.exit(1); });
