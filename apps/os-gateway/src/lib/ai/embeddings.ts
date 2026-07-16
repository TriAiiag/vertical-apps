/**
 * EMBEDDINGS — Production Adaptive Layer v3
 *
 * Version-aware embedding manager. Works correctly regardless of
 * pgvector version installed on Supabase.
 *
 * pgvector < 0.7.0  →  vector(3072), no index, sequential scan
 * pgvector >= 0.7.0 →  halfvec(3072), IVFFLAT index active
 *
 * Application code never needs to know which path is active.
 * Same embed() API, same return type, same DB insert format.
 *
 * Model priority (best → fallback):
 *   1. text-embedding-004         — 768-D  (HNSW-capable, lowest cost)
 *   2. gemini-embedding-2-preview — 3072-D (high quality, halfvec/sequential)
 *   3. gemini-embedding-001       — 3072-D (stable, halfvec/sequential)
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { createClient }        from '@supabase/supabase-js';

// ─── Model registry ───────────────────────────────────────────────────────────
export interface EmbeddingModelSpec {
    id:         string;
    dimensions: number;
    quality:    number;   // 10 = best
    notes:      string;
}

const MODEL_REGISTRY: EmbeddingModelSpec[] = [
    { id: 'text-embedding-004',         dimensions: 768,  quality: 10, notes: 'Preferred. HNSW-capable. Switches to automatically when authorized.' },
    { id: 'gemini-embedding-2-preview', dimensions: 3072, quality: 9,  notes: 'High quality preview. halfvec-indexed on pgvector 0.7+.' },
    { id: 'gemini-embedding-001',       dimensions: 3072, quality: 8,  notes: 'Stable fallback. halfvec-indexed on pgvector 0.7+.' },
    { id: 'embedding-001',              dimensions: 768,  quality: 6,  notes: 'Legacy fallback.' }
];

// ─── Result type ──────────────────────────────────────────────────────────────
export interface EmbeddingResult {
    vector:       number[];
    model:        string;
    dimensions:   number;
    quality:      number;
    storage_type: 'halfvec' | 'vector';  // what the DB column expects
}

// ─── DB schema inspector ──────────────────────────────────────────────────────
interface DBSchemaInfo {
    dimensions:   number | null;
    column_type:  'halfvec' | 'vector' | null;
    has_index:    boolean;
    pgvector_ver: string | null;
}

async function inspectDBSchema(): Promise<DBSchemaInfo> {
    try {
        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL  || '',
            process.env.SUPABASE_SERVICE_ROLE_KEY || ''
        );

        // Get column type and dimension
        const { data: dimData } = await supabase
            .rpc('get_vector_dimension', {
                p_table:  'knowledge_vault',
                p_column: 'embedding'
            });

        // Get column data type (vector vs halfvec)
        const { data: colData } = await supabase
            .rpc('get_embedding_column_info');

        // Check if index exists
        const { data: idxData } = await supabase
            .from('embedding_index_status')
            .select('indexname, pgvector_version')
            .limit(1);

        const pgvecVer    = idxData?.[0]?.pgvector_version ?? null;
        const hasIndex    = (idxData?.length ?? 0) > 0;
        const columnType  = (colData?.[0]?.column_type as 'halfvec' | 'vector') ?? 'vector';
        const dimensions  = dimData ?? null;

        return { dimensions, column_type: columnType, has_index: hasIndex, pgvector_ver: pgvecVer };

    } catch {
        // Schema inspection failed — safe defaults
        return { dimensions: null, column_type: null, has_index: false, pgvector_ver: null };
    }
}

// ─── Exponential backoff ──────────────────────────────────────────────────────
async function withExponentialBackoff<T>(
    fn:          () => Promise<T>,
    maxAttempts: number = 5,
    baseDelayMs: number = 1000
): Promise<T> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await fn();
        } catch (err: any) {
            lastError = err;
            const is429 = err?.status === 429 || String(err?.message).includes('429');
            if (!is429) throw err;  // Non-rate-limit errors propagate immediately
            if (attempt === maxAttempts) break;

            const delay  = baseDelayMs * Math.pow(2, attempt - 1);
            const jitter = Math.random() * 200;
            console.warn(`[Embeddings] Rate limit (attempt ${attempt}/${maxAttempts}). Waiting ${Math.round(delay + jitter)}ms...`);
            await new Promise(r => setTimeout(r, delay + jitter));
        }
    }
    throw lastError;
}

// ─── Embedding manager ────────────────────────────────────────────────────────
class EmbeddingManager {
    private genAI:            GoogleGenerativeAI | null = null;
    private activeModel:      EmbeddingModelSpec | null = null;
    private dbSchema:         DBSchemaInfo | null = null;
    private detectionDone:    boolean = false;
    private detectionPromise: Promise<void> | null = null;

    constructor() {}

    // ── Detection (runs once per process) ─────────────────────────────────────
    private async detect(): Promise<void> {
        if (this.detectionDone)    return;
        if (this.detectionPromise) { await this.detectionPromise; return; }

        this.detectionPromise = (async () => {
            // Lazy init genAI to ensure env vars are loaded
            if (!this.genAI) {
                this.genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
            }

            // Step 1: Inspect DB schema
            this.dbSchema = await inspectDBSchema();

            console.warn('');
            console.warn('══════════════════════════════════════════════════════════');
            console.warn('[Embeddings] Schema discovery complete:');
            console.warn(`  pgvector version : ${this.dbSchema.pgvector_ver ?? 'unknown'}`);
            console.warn(`  column type      : ${this.dbSchema.column_type ?? 'not found'}`);
            console.warn(`  dimensions       : ${this.dbSchema.dimensions ?? 'not found'}`);
            console.warn(`  index active     : ${this.dbSchema.has_index ? 'YES' : 'NO (sequential scan)'}`);
            console.warn('══════════════════════════════════════════════════════════');

            // Step 2: Probe models in priority order
            console.warn('[Embeddings] Probing available models...');

            for (const spec of MODEL_REGISTRY) {
                try {
                    const model  = this.genAI!.getGenerativeModel({ model: spec.id });
                    const result = await model.embedContent('probe');
                    const actual = result.embedding.values.length;

                    // Dimension mismatch vs spec
                    if (actual !== spec.dimensions) {
                        console.warn(`[Embeddings] ${spec.id} returned ${actual}D (expected ${spec.dimensions}D) — skipping`);
                        continue;
                    }

                    // Safety valve: dimension mismatch vs DB schema
                    if (this.dbSchema.dimensions !== null && actual !== this.dbSchema.dimensions) {
                        this.logDimensionMismatch(spec, actual);
                        continue;
                    }

                    // Model passes all checks
                    this.activeModel  = spec;
                    this.detectionDone = true;

                    console.warn(`[Embeddings] Auto-selected: ${spec.id} (${spec.dimensions}D | quality: ${spec.quality}/10)`);

                    if (!this.dbSchema.has_index) {
                        console.warn('[Embeddings] Note: no index active — sequential scan. Safe at current scale.');
                        console.warn('[Embeddings] Scale check: SELECT * FROM check_kb_scale();');
                    }

                    return;

                } catch (err: any) {
                    const reason = err?.status === 403 ? 'not authorized on this key'
                                 : err?.status === 404 ? 'model not found'
                                 : String(err?.message ?? 'unknown').slice(0, 80);
                    console.warn(`[Embeddings] ${spec.id} — ${reason}`);
                }
            }

            throw new Error(
                '[Embeddings] No embedding model is available that matches the DB schema. ' +
                `DB expects ${this.dbSchema.dimensions ?? '?'}-D. Check API key permissions.`
            );
        })();

        await this.detectionPromise;
    }

    private logDimensionMismatch(spec: EmbeddingModelSpec, actual: number): void {
        console.error('');
        console.error('╔══════════════════════════════════════════════════════════╗');
        console.error('║  EMBEDDING DIMENSION MISMATCH — MIGRATION REQUIRED       ║');
        console.error('╠══════════════════════════════════════════════════════════╣');
        console.error(`║  Best available model : ${spec.id.padEnd(32)}║`);
        console.error(`║  Model output         : ${String(actual + 'D').padEnd(32)}║`);
        console.error(`║  DB schema expects    : ${String(this.dbSchema!.dimensions + 'D').padEnd(32)}║`);
        console.error('║                                                          ║');
        console.error('║  Run 9.5_migrate_to_768d.sql to resize the column.      ║');
        console.error('║  Check: SELECT * FROM embedding_model_audit;             ║');
        console.error('╚══════════════════════════════════════════════════════════╝');
        console.error('');
    }

    // ── Public API ────────────────────────────────────────────────────────────
    async embed(text: string): Promise<EmbeddingResult> {
        await this.detect();
        const spec    = this.activeModel!;
        const model   = this.genAI!.getGenerativeModel({ model: spec.id });
        const result  = await withExponentialBackoff(() => model.embedContent(text));

        return {
            vector:       result.embedding.values,
            model:        spec.id,
            dimensions:   spec.dimensions,
            quality:      spec.quality,
            storage_type: this.dbSchema?.column_type ?? 'vector'
        };
    }

    async embedBatch(texts: string[]): Promise<EmbeddingResult[]> {
        const results: EmbeddingResult[] = [];
        for (let i = 0; i < texts.length; i++) {
            results.push(await this.embed(texts[i]));
            if (i < texts.length - 1) await new Promise(r => setTimeout(r, 200));
        }
        return results;
    }

    async getActiveSpec():     Promise<EmbeddingModelSpec> { await this.detect(); return this.activeModel!; }
    async getDBSchema():       Promise<DBSchemaInfo>       { await this.detect(); return this.dbSchema!; }
    get currentDimensions():   number  { return this.activeModel?.dimensions ?? 3072; }
    get currentModel():        string  { return this.activeModel?.id         ?? 'unknown'; }
    get isIndexed():           boolean { return this.dbSchema?.has_index     ?? false; }

    resetDetection(): void {
        this.detectionDone    = false;
        this.detectionPromise = null;
        this.activeModel      = null;
        this.dbSchema         = null;
        console.warn('[Embeddings] Detection cache cleared — will re-probe on next call.');
    }
}

// ─── Singleton ────────────────────────────────────────────────────────────────
export const embeddingManager = new EmbeddingManager();

export async function embed(text: string):         Promise<EmbeddingResult>   { return embeddingManager.embed(text); }
export async function embedBatch(texts: string[]): Promise<EmbeddingResult[]> { return embeddingManager.embedBatch(texts); }
export async function getActiveEmbeddingSpec():    Promise<EmbeddingModelSpec> { return embeddingManager.getActiveSpec(); }
export async function getDBSchemaInfo():           Promise<DBSchemaInfo>       { return embeddingManager.getDBSchema(); }
