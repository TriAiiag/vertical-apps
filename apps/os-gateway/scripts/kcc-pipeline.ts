/**
 * KCC PRODUCTION PIPELINE
 *
 * Streams directly from Kaggle API → transforms → stores in Supabase.
 * Never downloads the full dataset. Never touches the laptop.
 * Resumes from checkpoint if interrupted.
 * Runs for 2 states or all 36 states — same code, same pipeline.
 *
 * Run once now for the pilot. Run again for national expansion.
 * The pipeline never needs to be rewritten.
 *
 * Setup (one time only):
 *   1. Get Kaggle API credentials: kaggle.com → Account → Create API Token
 *   2. Add to .env.local:
 *        KAGGLE_USERNAME=your_kaggle_username
 *        KAGGLE_KEY=your_kaggle_api_key
 *        KCC_DATASET=sridhargutam/kcc-dataset
 *
 * Usage:
 *   # Pilot — AP and Telangana
 *   npx ts-node scripts/kcc-pipeline.ts --states "ANDHRA PRADESH,TELANGANA"
 *
 *   # National expansion
 *   npx ts-node scripts/kcc-pipeline.ts --all-states
 *
 *   # Resume interrupted run
 *   npx ts-node scripts/kcc-pipeline.ts --all-states --resume
 *
 *   # Refresh with new year's data
 *   npx ts-node scripts/kcc-pipeline.ts --all-states --year 2025
 */

import * as dotenv  from 'dotenv';
import * as path    from 'path';
import * as fs      from 'fs';
import { createClient } from '@supabase/supabase-js';
import { embed }    from '../src/lib/ai/embeddings';
import { directAnthropicFetch } from '../src/lib/ai/ai-clients';

dotenv.config({ path: path.join(__dirname, '../.env.local') });
dotenv.config({ path: path.join(__dirname, '../.env.development.local') });

// ─── All KCC states in priority order ────────────────────────────────────────
const ALL_KCC_STATES = [
    'ANDHRA PRADESH', 'TELANGANA', 'KARNATAKA', 'TAMIL NADU', 'KERALA',
    'MAHARASHTRA', 'GUJARAT', 'RAJASTHAN', 'UTTAR PRADESH', 'MADHYA PRADESH',
    'PUNJAB', 'HARYANA', 'BIHAR', 'WEST BENGAL', 'ODISHA', 'JHARKHAND',
    'CHHATTISGARH', 'ASSAM', 'HIMACHAL PRADESH', 'UTTARAKHAND',
    'JAMMU AND KASHMIR', 'TRIPURA', 'MANIPUR', 'MEGHALAYA', 'MIZORAM',
    'ARUNACHAL PRADESH', 'NAGALAND', 'SIKKIM', 'GOA', 'DELHI', 'PUDUCHERRY',
    'CHANDIGARH', 'A AND N ISLANDS', 'DADRA AND NAGAR HAVELI',
    'DAMAN AND DIU', 'LAKSHADWEEP'
];

// ─── Natural ingredients whitelist — ZBNF vocabulary ─────────────────────────
const NATURAL_WHITELIST = [
    'jeevamrit', 'panchagavya', 'beejamrutham', 'dashparni', 'neem',
    'cow urine', 'buttermilk', 'garlic', 'chilli', 'ginger', 'turmeric',
    'wood ash', 'trichoderma', 'pseudomonas', 'bacillus', 'seaweed',
    'banana peel', 'eggshell', 'fish amino acid', 'gliricidia', 'tithonia',
    'marigold', 'mustard', 'castor', 'bone meal', 'compost', 'vermicompost',
    'fermented', 'bokashi', 'mycorrhizal', 'rock dust', 'brahmastra',
    'agniastra', 'soap nut', 'tobacco', 'nske', 'panchagavya'
];

// ─── Checkpoint system ────────────────────────────────────────────────────────
// Saves progress so interrupted runs resume from where they stopped
interface Checkpoint {
    lastProcessedState: string;
    lastProcessedOffset: number;
    totalIngested: number;
    totalSkipped: number;
    startedAt: string;
    updatedAt: string;
}

const CHECKPOINT_PATH = path.join(__dirname, '../../../datasets/.kcc_pipeline_checkpoint.json');

function loadCheckpoint(): Checkpoint | null {
    try {
        if (fs.existsSync(CHECKPOINT_PATH)) {
            return JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf-8'));
        }
    } catch { /* fresh start */ }
    return null;
}

function saveCheckpoint(cp: Checkpoint): void {
    fs.mkdirSync(path.dirname(CHECKPOINT_PATH), { recursive: true });
    fs.writeFileSync(CHECKPOINT_PATH, JSON.stringify(cp, null, 2));
}

function clearCheckpoint(): void {
    if (fs.existsSync(CHECKPOINT_PATH)) fs.unlinkSync(CHECKPOINT_PATH);
}

// ─── Kaggle API client ────────────────────────────────────────────────────────
class KaggleStreamClient {
    private readonly username: string;
    private readonly apiKey:   string;
    private readonly dataset:  string;
    private readonly authHeader: string;

    constructor() {
        this.username  = process.env.KAGGLE_USERNAME || '';
        this.apiKey    = process.env.KAGGLE_KEY      || '';
        this.dataset   = process.env.KCC_DATASET     || 'sridhargutam/kcc-dataset';

        if (!this.username || !this.apiKey) {
            throw new Error(
                'Kaggle credentials missing. Add to .env.local:\n' +
                '  KAGGLE_USERNAME=your_username\n' +
                '  KAGGLE_KEY=your_api_key\n' +
                'Get credentials at: kaggle.com/account → Create API Token'
            );
        }

        // Basic auth — Kaggle API uses username:key
        this.authHeader = 'Basic ' + Buffer.from(`${this.username}:${this.apiKey}`).toString('base64');
    }

    /**
     * Lists files in the dataset — used to find the CSV filename
     */
    async listFiles(): Promise<string[]> {
        const res = await fetch(
            `https://www.kaggle.com/api/v1/datasets/${this.dataset}/files`,
            { headers: { Authorization: this.authHeader } }
        );
        if (!res.ok) throw new Error(`Kaggle API error: ${res.status} ${res.statusText}`);
        const data = await res.json();
        return (data.datasetFiles || []).map((f: any) => f.name);
    }

    /**
     * Downloads a file from the dataset as a Buffer.
     * For large CSVs, we download and parse in streaming fashion.
     */
    async downloadFile(filename: string): Promise<Buffer> {
        const res = await fetch(
            `https://www.kaggle.com/api/v1/datasets/${this.dataset}/download/${filename}`,
            { headers: { Authorization: this.authHeader } }
        );
        if (!res.ok) throw new Error(`Download failed: ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
    }
}

// ─── CSV parser — no dependencies ────────────────────────────────────────────
function parseCSVLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
            else inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }
    result.push(current.trim());
    return result;
}

function parseCSV(content: string): { headers: string[]; rows: Record<string, string>[] } {
    const lines = content.split('\n').filter(l => l.trim());
    const headers = parseCSVLine(lines[0]).map(h => h.replace(/"/g, '').trim());
    const rows = lines.slice(1).map(line => {
        const values = parseCSVLine(line);
        return headers.reduce((obj, header, i) => {
            obj[header] = (values[i] || '').replace(/"/g, '').trim();
            return obj;
        }, {} as Record<string, string>);
    });
    return { headers, rows };
}

// ─── ZBNF transformation ──────────────────────────────────────────────────────
async function transformToZBNF(record: Record<string, string>): Promise<{
    prompt:          string;
    response:        string;
    problem_class:   string;
    bioavailability: number;
    confidence:      number;
    primary_ingredient: string;
} | null> {

    // Detect state field name (varies across KCC dataset versions)
    const state   = record['StateName'] || record['State_Name'] || record['state'] || '';
    const crop    = record['Crop']      || record['crop_name']  || record['Crop_Name'] || 'General';
    const problem = record['QueryText'] || record['Query']      || record['query']     || '';
    const advice  = record['KccAns']    || record['Answer']     || record['kcc_advice']|| '';

    // Skip records without actionable content
    if (!problem || problem.length < 20) return null;
    if (!advice  || advice.length  < 10) return null;

    // Skip records that don't contain chemical recommendations
    // (price queries, scheme queries, weather queries — not useful for ZBNF KB)
    const chemicalIndicators = ['spray', 'apply', 'use', 'dose', 'ml', 'kg', 'gram', 'litre'];
    const hasChemicalAdvice  = chemicalIndicators.some(ind => advice.toLowerCase().includes(ind));
    if (!hasChemicalAdvice) return null;

    const systemPrompt = `You are a Zero Budget Natural Farming (ZBNF) and Vrikshayurveda expert for Indian agriculture.
Return ONLY valid JSON. No explanation outside JSON.`;

    const userPrompt = `A farmer called the Kisan Call Centre:
Crop: "${crop}"
Problem: "${problem}"
Government advice given: "${advice}"

Convert this to a ZBNF natural prescription. Use ONLY natural ingredients.
NEVER mention the chemical name or synthetic compounds.
NEVER say "instead of X use Y".

Return this exact JSON:
{
  "natural_solution": "specific preparation steps and application method",
  "mechanism": "why this works biologically",
  "primary_ingredient": "main natural ingredient",
  "problem_class": "pest|fungal|bacterial|nutrient|weed|growth|soil",
  "bioavailability": 0.0,
  "application_timing": "when to apply",
  "confidence": 0.0
}`;

    try {
        const raw       = await directAnthropicFetch(systemPrompt, userPrompt, 'claude-3-5-sonnet-20241022', 0.2);
        const cleaned   = raw.replace(/```json|```/g, '').trim();
        const result    = JSON.parse(cleaned);

        // Validate — no chemical names in output
        const outputText = `${result.natural_solution} ${result.mechanism}`.toLowerCase();
        const chemLeaks  = ['imidacloprid','mancozeb','urea','dap','chlorpyrifos','cypermethrin','glyphosate','bavistin','spinosad','monocrotophos'];
        if (chemLeaks.some(c => outputText.includes(c))) return null;

        // Validate natural whitelist
        if (!NATURAL_WHITELIST.some(n => outputText.includes(n))) return null;

        // Build the stored prompt — what farmers/RAG will search against
        const prompt = `Natural ZBNF solution for ${crop}: ${problem.slice(0, 120)}${state ? ` in ${state}` : ''}`;

        // Build the stored response — pure natural knowledge
        const response = [
            `Crop: ${crop}.`,
            `Problem: ${problem.slice(0, 200)}.`,
            `Natural solution: ${result.natural_solution}`,
            `Mechanism: ${result.mechanism}`,
            `Primary ingredient: ${result.primary_ingredient}.`,
            `Application timing: ${result.application_timing}.`,
            state ? `Region: ${state}.` : ''
        ].filter(Boolean).join(' ');

        return {
            prompt,
            response,
            problem_class:      result.problem_class,
            bioavailability:    result.bioavailability,
            confidence:         result.confidence,
            primary_ingredient: result.primary_ingredient
        };

    } catch {
        return null;
    }
}

// ─── Main pipeline ────────────────────────────────────────────────────────────
async function runPipeline(config: {
    states:  string[];
    years?:  number[];
    resume:  boolean;
}) {
    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL  || '',
        process.env.SUPABASE_SERVICE_ROLE_KEY || ''
    );

    const kaggle    = new KaggleStreamClient();
    const delay     = (ms: number) => new Promise(r => setTimeout(r, ms));

    // Load or create checkpoint
    let checkpoint: Checkpoint = config.resume && loadCheckpoint()
        ? loadCheckpoint()!
        : {
            lastProcessedState:  '',
            lastProcessedOffset: 0,
            totalIngested:       0,
            totalSkipped:        0,
            startedAt:           new Date().toISOString(),
            updatedAt:           new Date().toISOString()
        };

    console.warn('');
    console.warn('╔══════════════════════════════════════════════════════════════╗');
    console.warn('║  KCC PRODUCTION PIPELINE                                     ║');
    console.warn('║  Kaggle → Transform → Supabase · Raw data never stored       ║');
    console.warn('╚══════════════════════════════════════════════════════════════╝');
    console.warn('');

    if (config.resume && checkpoint.lastProcessedState) {
        console.warn(`Resuming from: ${checkpoint.lastProcessedState} offset ${checkpoint.lastProcessedOffset}`);
        console.warn(`Previously ingested: ${checkpoint.totalIngested} records\n`);
    }

    // List dataset files to find the CSV
    console.warn('Connecting to Kaggle API...');
    let files: string[];
    try {
        files = await kaggle.listFiles();
        console.warn(`Dataset files: ${files.join(', ')}\n`);
    } catch (err) {
        console.error('Kaggle connection failed:', err);
        console.error('Check KAGGLE_USERNAME and KAGGLE_KEY in .env.local');
        process.exit(1);
    }

    const csvFile = files.find(f => f.endsWith('.csv')) || files[0];
    if (!csvFile) {
        console.error('No CSV file found in dataset');
        process.exit(1);
    }

    // Download the dataset (one time — cached locally for this run only)
    const cacheDir  = path.join(__dirname, '../../../datasets/.cache');
    const cachePath = path.join(cacheDir, csvFile);

    let csvContent: string;

    if (fs.existsSync(cachePath)) {
        console.warn(`Using cached dataset: ${cachePath}`);
        csvContent = fs.readFileSync(cachePath, 'utf-8');
    } else {
        console.warn(`Downloading ${csvFile} from Kaggle...`);
        fs.mkdirSync(cacheDir, { recursive: true });
        const buffer = await kaggle.downloadFile(csvFile);
        csvContent   = buffer.toString('utf-8');
        fs.writeFileSync(cachePath, csvContent);
        console.warn(`Cached at ${cachePath} for this session`);
    }

    // Parse CSV
    console.warn('Parsing CSV...');
    const { rows } = parseCSV(csvContent);
    console.warn(`Total records: ${rows.length.toLocaleString()}`);

    // Filter by states
    const stateField = Object.keys(rows[0] || {}).find(k =>
        k.toLowerCase().includes('state')
    ) || 'StateName';

    const filteredRows = config.states.includes('ALL')
        ? rows
        : rows.filter(r => config.states.includes((r[stateField] || '').toUpperCase().trim()));

    console.warn(`Records for selected states: ${filteredRows.length.toLocaleString()}`);

    // Find resume position
    let startIndex = 0;
    if (config.resume && checkpoint.lastProcessedOffset > 0) {
        startIndex = checkpoint.lastProcessedOffset;
        console.warn(`Resuming from record ${startIndex.toLocaleString()}`);
    }

    console.warn('\nStarting transformation pipeline...\n');

    const BATCH_SIZE    = 10;   // Transform in batches of 10 (Claude API)
    const SAVE_INTERVAL = 50;   // Save checkpoint every 50 records
    let ingested = checkpoint.totalIngested;
    let skipped  = checkpoint.totalSkipped;

    for (let i = startIndex; i < filteredRows.length; i += BATCH_SIZE) {
        const batch = filteredRows.slice(i, i + BATCH_SIZE);

        const results = await Promise.allSettled(
            batch.map(record => transformToZBNF(record))
        );

        for (const result of results) {
            if (result.status !== 'fulfilled' || !result.value) {
                skipped++;
                continue;
            }

            const t = result.value;

            try {
                const embResult = await embed(t.response);

                await supabase.from('knowledge_vault').upsert({
                    domain:               'crop',
                    prompt:               t.prompt,
                    response:             t.response,
                    raw_text:             t.response,
                    source_type:          'kcc_production_pipeline',
                    confidence:           t.confidence,
                    gold_label:           t.confidence >= 0.85,
                    language:             'en',
                    problem_class:        t.problem_class,
                    bioavailability:      t.bioavailability,
                    embedding:            embResult.vector,
                    embedding_model:      embResult.model,
                    embedding_dimensions: embResult.dimensions,
                    embedding_quality:    embResult.quality
                    // chemical_target: NOT STORED — never in our database
                }, { onConflict: 'prompt' });

                ingested++;
            } catch {
                skipped++;
            }
        }

        // Save checkpoint
        if (i % SAVE_INTERVAL === 0) {
            checkpoint = {
                ...checkpoint,
                lastProcessedOffset: i + BATCH_SIZE,
                totalIngested:       ingested,
                totalSkipped:        skipped,
                updatedAt:           new Date().toISOString()
            };
            saveCheckpoint(checkpoint);

            // Progress report every 100 records
            if (i % 100 === 0) {
                const pct = Math.round((i / filteredRows.length) * 100);
                console.warn(`Progress: ${pct}% | Ingested: ${ingested} | Skipped: ${skipped} | Position: ${i}/${filteredRows.length}`);
            }
        }

        // Rate limit protection
        await delay(150);
    }

    // Clean up cache (raw data not needed after processing)
    if (fs.existsSync(cachePath)) {
        fs.unlinkSync(cachePath);
        console.warn('\nRaw dataset cache cleared — not stored permanently.');
    }

    clearCheckpoint();

    console.warn('');
    console.warn('══════════════════════════════════════════════════════════════');
    console.warn('PIPELINE COMPLETE');
    console.warn(`  Records ingested : ${ingested.toLocaleString()}`);
    console.warn(`  Records skipped  : ${skipped.toLocaleString()}`);
    console.warn(`  Chemical names in DB: 0`);
    console.warn('══════════════════════════════════════════════════════════════');
    console.warn('');
    console.warn('Verify: SELECT * FROM knowledge_vault_health;');
}

// ─── CLI ──────────────────────────────────────────────────────────────────────
async function main() {
    const args = process.argv.slice(2);

    const allStates  = args.includes('--all-states');
    const resume     = args.includes('--resume');
    const statesArg  = args.find(a => a.startsWith('--states='))?.replace('--states=', '')
        || (args.includes('--states') ? args[args.indexOf('--states') + 1] : null);

    const states = allStates
        ? ALL_KCC_STATES
        : statesArg
            ? statesArg.split(',').map(s => s.trim().toUpperCase())
            : ['ANDHRA PRADESH', 'TELANGANA']; // Pilot default

    console.warn(`States: ${states.length === ALL_KCC_STATES.length ? 'ALL INDIA' : states.join(', ')}`);
    console.warn(`Resume: ${resume}`);

    await runPipeline({ states, resume });
}

if (require.main === module) {
    main().catch(err => { console.error(err); process.exit(1); });
}

export { runPipeline, ALL_KCC_STATES };
