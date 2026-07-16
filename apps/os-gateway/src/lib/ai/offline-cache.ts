import { openDB, IDBPDatabase } from 'idb';

/**
 * JAYEONE OS — OFFLINE AI CACHE
 * 
 * Works purely in the browser's IndexedDB. 
 * Stores the last 200 AI results so the farmer remains "intelligent" 
 * even in dead-zones. This is the first stop in the Offline Logic.
 */

const DB_NAME = 'jayeone_knowledge_cache';
const STORE_NAME = 'ai_results';
const MAX_CACHE_SIZE = 200;

let dbPromise: Promise<IDBPDatabase> | null = null;

const getDB = () => {
  if (typeof window === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('timestamp', 'timestamp');
          store.createIndex('domain', 'domain');
        }
      },
    });
  }
  return dbPromise;
};

export interface CachedAIResult {
  id: string;
  query: string;
  response: string;
  domain: string;
  confidence: number;
  timestamp: string;
  similarity?: number; // for local search
}

/**
 * Saves a result to the local IndexedDB cache.
 * Keeps only the last 200 entries to save disk space on rural phones.
 */
export async function cacheAIResult(result: Omit<CachedAIResult, 'id' | 'timestamp'>) {
  const db = await getDB();
  if (!db) return;

  const entry: CachedAIResult = {
    ...result,
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };

  await db.put(STORE_NAME, entry);

  // Clean up old entries if we exceed MAX_CACHE_SIZE
  const all = await db.getAllKeys(STORE_NAME);
  if (all.length > MAX_CACHE_SIZE) {
    const sorted = await db.getAllFromIndex(STORE_NAME, 'timestamp');
    const toDelete = sorted.slice(0, all.length - MAX_CACHE_SIZE);
    for (const item of toDelete) {
      await db.delete(STORE_NAME, item.id);
    }
  }
}

/**
 * Searches the local IndexedDB cache for a similar past question.
 * Uses simple word overlap (Jaccard-ish) for offline similarity.
 */
export async function searchLocalCache(query: string, domain?: string): Promise<CachedAIResult | null> {
  const db = await getDB();
  if (!db) return null;

  const results = await db.getAll(STORE_NAME);
  const filtered = domain ? results.filter(r => r.domain === domain) : results;

  const queryWords = query.toLowerCase().split(/\W+/).filter(w => w.length > 3);
  
  let bestMatch: CachedAIResult | null = null;
  let bestScore = 0;

  for (const res of filtered) {
    const resWords = res.query.toLowerCase().split(/\W+/);
    const intersection = queryWords.filter(w => resWords.includes(w));
    const score = intersection.length / Math.max(queryWords.length, 1);

    if (score > 0.6 && score > bestScore) {
      bestScore = score;
      bestMatch = { ...res, similarity: score };
    }
  }

  return bestMatch;
}

/**
 * Clears the entire local knowledge cache.
 */
export async function clearLocalCache() {
  const db = await getDB();
  if (!db) return;
  await db.clear(STORE_NAME);
}
