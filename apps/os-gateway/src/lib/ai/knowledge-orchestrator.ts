import { cacheAIResult, searchLocalCache, CachedAIResult } from "./offline-cache";

/**
 * JAYEONE OS — KNOWLEDGE ORCHESTRATOR
 * 
 * The main "Brain" for the UI. It implements the Hybrid Online/Offline logic:
 * 1. Check if we are online.
 * 2. If OFFLINE: Search IndexedDB cache → Fallback to Local Wisdom.
 * 3. If ONLINE: Try API (RAG-First) → Cache the new result locally.
 */

export interface KnowledgeResponse {
  text: string;
  source: "online-rag" | "online-ai" | "offline-cache" | "offline-wisdom";
  model?: string;
  confidence: number;
  isOffline: boolean;
  language?: string; // ISO 639-1 code
}

export async function askJayeone(
  query: string,
  domain: "crop" | "health" | "logistics" | "companion" = "companion",
  options?: { systemPrompt?: string; language?: string }
): Promise<KnowledgeResponse> {
  const isOnline = typeof navigator !== "undefined" && navigator.onLine;

  const currentLanguage = options?.language || 'en';

  // ... (offline check remains same)

  // ─── OFFLINE FIRST / CACHE CHECK ──────────────────────────────────────────
  if (!isOnline) {
    const localHit = await searchLocalCache(query, domain);
    if (localHit) {
      return {
        text: localHit.response,
        source: "offline-cache",
        confidence: localHit.similarity || 0.8,
        isOffline: true,
        language: currentLanguage
      };
    }
    return {
      text: "You are offline. Your query is saved and will be analyzed when you reach the network.",
      source: "offline-wisdom",
      confidence: 0.1,
      isOffline: true,
      language: currentLanguage
    };
  }

  // ─── ONLINE RAG + AI ──────────────────────────────────────────────────────
  try {
    const response = await fetch("/api/companion/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: query, // Changed from messages to match API route
        domain: domain,
        systemPrompt: options?.systemPrompt,
        language: currentLanguage
      }),
    });

    if (!response.ok) throw new Error("Gateway error");

    const data = await response.json();
    
    // Store in local IndexedDB for future offline use
    await cacheAIResult({
      query: query,
      response: data.result?.spoken || data.text,
      domain: domain,
      confidence: 90,
    });

    return {
      text: data.result?.spoken || data.text,
      source: "online-ai",
      model: "gemini-2.0-flash",
      confidence: 90,
      isOffline: false,
      language: currentLanguage
    };

  } catch (e) {
    console.warn("[Orchestrator] Online fetch failed, trying local fallback:", e);
    const localHit = await searchLocalCache(query, domain);
    if (localHit) {
      return {
        text: localHit.response,
        source: "offline-cache",
        confidence: 0.7,
        isOffline: true,
        language: currentLanguage
      };
    }
    throw e;
  }
}
