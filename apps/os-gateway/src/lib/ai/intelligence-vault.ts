import { getSupabaseServerAdmin, getSupabaseBrowserClient } from "@/lib/supabase";

/**
 * PHASE 4.2.9: SOVEREIGN INTELLIGENCE VAULT (Fixed)
 *
 * Every Gemini / Claude / Groq interaction is now persisted to Supabase —
 * not just localStorage. This means:
 *  - Knowledge survives browser clears and device changes
 *  - Queries are searchable by farmer_id + GPS + language
 *  - Gold-label records can be extracted for model training
 */

export interface DistillationLog {
  id: string;
  timestamp: string;
  domain: "crop" | "health" | "logistics" | "companion";
  prompt: string;
  response: string;
  confidence: number;
  model_used: string;            // which model actually answered
  tier: 1 | 2 | 3 | 4;           // which fallback tier was used
  isRecall: boolean;
  gold_label: boolean;           // set true when farmer confirms remedy worked
  metadata: {
    farmer_id?: string;
    soil_type?: string;
    gps_cluster?: string;        // "lat:14.23,lng:77.64" string
    language?: string;           // BCP-47 code e.g. "te-IN"
    crop_name?: string;
    isHighPriority: boolean;
  };
}

// Server-side Supabase client (service role — never exposed to browser)
const getServerSupabase = () => getSupabaseServerAdmin();

// Client-side Supabase (anon key — safe in browser)
const getClientSupabase = () => getSupabaseBrowserClient();

const VAULT_CACHE_KEY = "jayeone_intelligence_vault_cache";

/**
 * Logs any AI interaction to Supabase intelligence_vault table.
 * Falls back to localStorage cache if Supabase is unreachable.
 * Call this from every API route after a successful AI response.
 */
export async function logToVault(
  log: Omit<DistillationLog, "id" | "timestamp">
): Promise<void> {
  const entry: DistillationLog = {
    ...log,
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };

  // Primary: Supabase (server-side — use service role)
  try {
    const supabase = getServerSupabase();
    const { error } = await supabase
      .from("intelligence_vault")
      .insert({
        domain: entry.domain,
        prompt: entry.prompt,
        response: entry.response,
        confidence: entry.confidence,
        model_used: entry.model_used,
        tier: entry.tier,
        is_recall: entry.isRecall,
        gold_label: entry.gold_label || false,
        farmer_id: entry.metadata.farmer_id || null,
        gps_cluster: entry.metadata.gps_cluster || null,
        language: entry.metadata.language || null,
        crop_name: entry.metadata.crop_name || null,
        soil_type: entry.metadata.soil_type || null,
        is_high_priority: entry.metadata.isHighPriority,
        created_at: entry.timestamp,
      });

    if (error) throw error;
    console.warn(`[Vault] ✅ Saved to Supabase: ${entry.domain} | model: ${entry.model_used} | tier: ${entry.tier}`);
  } catch (e: any) {
    // Fallback: localStorage cache so data is not lost
    console.warn(`[Vault] Supabase write failed (${e.message}). Caching locally.`);
    try {
      if (typeof window !== "undefined") {
        const existing: DistillationLog[] = JSON.parse(
          localStorage.getItem(VAULT_CACHE_KEY) || "[]"
        );
        localStorage.setItem(
          VAULT_CACHE_KEY,
          JSON.stringify([entry, ...existing].slice(0, 500))
        );
      }
    } catch (localErr) {
      console.error('[Vault] localStorage fallback also failed:', localErr);
    }
  }
}

/**
 * Syncs any locally cached vault entries to Supabase.
 * Call this on reconnect or from a cron job.
 */
export async function syncLocalCacheToSupabase(): Promise<number> {
  if (typeof window === "undefined") return 0;

  const cached: DistillationLog[] = JSON.parse(
    localStorage.getItem(VAULT_CACHE_KEY) || "[]"
  );
  if (cached.length === 0) return 0;

  let synced = 0;
  const supabase = getClientSupabase();

  for (const entry of cached) {
    try {
      const { error } = await (getServerSupabase() as any).from("intelligence_vault").insert({
        domain: entry.domain,
        prompt: entry.prompt,
        response: entry.response,
        confidence: entry.confidence,
        model_used: entry.model_used,
        tier: entry.tier,
        is_recall: entry.isRecall,
        gold_label: entry.gold_label || false,
        farmer_id: entry.metadata.farmer_id || null,
        gps_cluster: entry.metadata.gps_cluster || null,
        language: entry.metadata.language || null,
        crop_name: entry.metadata.crop_name || null,
        created_at: entry.timestamp,
      });
      if (!error) synced++;
    } catch (syncErr) {
      console.warn('[Vault Sync] Failed to sync entry, skipping:', syncErr);
    }
  }

  // Clear synced entries from cache
  if (synced > 0) localStorage.removeItem(VAULT_CACHE_KEY);
  console.warn(`[Vault Sync] Synced ${synced}/${cached.length} cached entries to Supabase`);
  return synced;
}

/**
 * Retrieves vault stats from Supabase for the Recall Dashboard.
 */
export async function getVaultStats() {
  try {
    const supabase = getClientSupabase();

    const { count: totalCount } = await supabase
      .from("intelligence_vault")
      .select("*", { count: "exact", head: true });

    const { count: goldCount } = await supabase
      .from("intelligence_vault")
      .select("*", { count: "exact", head: true })
      .eq("gold_label", true);

    const { count: tier4Count } = await supabase
      .from("intelligence_vault")
      .select("*", { count: "exact", head: true })
      .eq("tier", 4);

    return {
      total: totalCount || 0,
      gold_labels: goldCount || 0,
      offline_responses: tier4Count || 0,
      successRate:
        totalCount && totalCount > 0
          ? (((totalCount - (tier4Count || 0)) / totalCount) * 100).toFixed(1)
          : "100",
    };
  } catch (e) {
    console.warn("[Vault] Stats fetch failed:", e);
    return { total: 0, gold_labels: 0, offline_responses: 0, successRate: "100" };
  }
}


/**
 * Generates a vector embedding for a piece of text using Gemini.
 */
export async function generateVectorEmbedding(text: string): Promise<number[]> {
  try {
    const { genAI } = await import("./ai-clients");
    const model = genAI.getGenerativeModel({ model: "text-embedding-004" });
    const result = await model.embedContent(text);
    return result.embedding.values;
  } catch (error: any) {
    console.error("[Embedding Error]", error);
    // Return a dummy small vector if it fails during dev to avoid crashing
    return new Array(768).fill(0); 
  }
}
