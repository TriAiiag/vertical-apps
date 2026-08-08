import Anthropic from "@anthropic-ai/sdk";
import { genAI } from "@/lib/ai/ai-clients";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { getLocalHealingAdvice } from "./local-wisdom";
import { MODEL_CONFIG } from "./model-config";
import { AI_TIMEOUTS } from "../config/ai-timeouts";

// ─── WHY THE MODULE-LEVEL SUPABASE CALL WAS REMOVED ─────────────────────────
//
// Old code had:
//   const supabase = getSupabaseServerAdmin(); // ← line 10, module scope
//
// Module-scope calls run when the module is first imported — which happens
// during Next.js build, during SSR, and in any edge context before env vars
// are guaranteed to be available. getSupabaseServerAdmin also throws if called
// in the browser (which this import can reach via SSR hydration).
//
// Fix: supabase client is now created inside each function that needs it.
// Each call gets a fresh client created at request time, when env vars are live.

// ─── Clients ─────────────────────────────────────────────────────────────────
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY || "" });
const GROQ_API_KEY = process.env.GROQ_API_KEY || "";

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Model controlled by env var — change without a code deploy.
// WHY: 'claude-3-5-sonnet-20241022' was hardcoded across multiple files.
// Updating models requires a PR + deployment. With env vars, it's an instant
// Vercel dashboard change that takes effect on next cold start.
const CLAUDE_MODEL = MODEL_CONFIG.CLAUDE_PRIMARY;

export interface ModelResponse {
    text: string;
    model_used: string;
    tier: 1 | 2 | 3 | 4 | 0;
    fallback_reason?: string;
    similarity?: number;
}

export interface TextPayload {
    systemPrompt: string;
    userMessage: string;
    domain?: "crop" | "health" | "logistics" | "companion";
}

// ─── Tier 0: Semantic RAG ─────────────────────────────────────────────────────
async function callVectorSearch(payload: TextPayload): Promise<ModelResponse | null> {
    // Create client inside function — not at module scope
    const supabase = getSupabaseServerAdmin();

    try {
        const model = genAI.getGenerativeModel({ model: "text-embedding-004" });
        const embedResult = await model.embedContent(payload.userMessage);
        const queryVector = embedResult.embedding.values;

        const { data: matches, error } = await supabase.rpc("match_knowledge", {
            query_embedding: queryVector,
            match_threshold: 0.85,
            match_count: 1,
            filter_domain: payload.domain || null,
        });

        if (!error && matches && matches.length > 0) {
            console.warn(
                `[RAG] Found similar knowledge with ${matches[0].similarity.toFixed(2)} confidence.`
            );
            return {
                text: matches[0].response,
                model_used: `semantic-cache (prev: ${matches[0].prompt.substring(0, 20)}...)`,
                tier: 0,
                similarity: matches[0].similarity,
            };
        }
    } catch (e) {
        console.warn("[RAG] Vector search failed, falling back to live AI:", e);
    }
    return null;
}

// ─── Auto-embedder ────────────────────────────────────────────────────────────
async function saveToKnowledgeVault(payload: TextPayload, responseText: string) {
    const supabase = getSupabaseServerAdmin();

    try {
        const model = genAI.getGenerativeModel({ model: "text-embedding-004" });
        const embedResult = await model.embedContent(payload.userMessage);
        const embedding = embedResult.embedding.values;

        await supabase.from("intelligence_vault").insert({
            domain: payload.domain || "companion",
            prompt: payload.userMessage,
            response: responseText,
            confidence: 90,
            model_used: MODEL_CONFIG.GEMINI_PRIMARY,
            tier: 1,
            embedding,
        });

        console.warn("[RAG] New knowledge embedded and stored.");
    } catch (e) {
        console.warn("[RAG] Failed to store new knowledge vector:", e);
    }
}

// ─── Tier 1: Gemini Flash ────────────────────────────────────────────────────
async function callGemini(payload: TextPayload): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUTS.GEMINI_API_MS);
    try {
        const model = genAI.getGenerativeModel({ model: MODEL_CONFIG.GEMINI_PRIMARY });
        const chat = model.startChat({ systemInstruction: payload.systemPrompt });
        const result = await chat.sendMessage(payload.userMessage, {
            signal: controller.signal
        });
        return result.response.text();
    } catch (e: any) {
        if (e.name === 'AbortError') throw new Error(`Gemini timed out after ${AI_TIMEOUTS.GEMINI_API_MS}ms`);
        throw e;
    } finally {
        clearTimeout(timer);
    }
}

// ─── Tier 2: Claude ───────────────────────────────────────────────────────────
async function callClaude(payload: TextPayload): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUTS.CLAUDE_API_MS);
    try {
        const message = await anthropic.messages.create({
            model: CLAUDE_MODEL,
            max_tokens: 2048,
            system: payload.systemPrompt,
            messages: [{ role: "user", content: payload.userMessage }],
        }, { signal: controller.signal });
        
        const block = message.content[0];
        if (block.type !== "text") throw new Error("Claude returned non-text block");
        return block.text;
    } catch (e: any) {
        if (e.name === 'AbortError') throw new Error(`Claude timed out after ${AI_TIMEOUTS.CLAUDE_API_MS}ms`);
        throw e;
    } finally {
        clearTimeout(timer);
    }
}

// ─── Tier 3: Groq + Llama ─────────────────────────────────────────────────────
async function callGroq(payload: TextPayload): Promise<string> {
    if (!GROQ_API_KEY) throw new Error("No GROQ_API_KEY set");

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${GROQ_API_KEY}`,
        },
        body: JSON.stringify({
            model: MODEL_CONFIG.GROQ_LLAMA,
            messages: [
                { role: "system", content: payload.systemPrompt },
                { role: "user", content: payload.userMessage },
            ],
            max_tokens: 2048,
            temperature: 0.3,
        }),
        signal: AbortSignal.timeout(AI_TIMEOUTS.GROQ_API_MS),
    });

    if (!response.ok) throw new Error(`Groq error: ${response.status}`);
    const data = await response.json();
    return data.choices[0].message.content;
}

// ─── Tier 4: Local Wisdom ─────────────────────────────────────────────────────
function callLocalWisdom(userMessage: string): string {
    const lower = userMessage.toLowerCase();
    const signalKeys = [
        "yellow_leaf", "white_spots", "aphid", "mildew", "rust",
        "wilt", "blight", "heat_stress", "root_rot", "spider_mite",
    ];
    const matchedKey = signalKeys.find((k) => lower.includes(k.replace("_", "")));
    const advice = getLocalHealingAdvice(matchedKey || "unknown");

    return JSON.stringify({
        disease: advice.signal,
        remedy: {
            immediate: advice.advice,
            preparation: advice.formulation_ref || "Apply as directed",
        },
        source: "local_wisdom_kb",
        escalate: true,
    });
}

// ─── Main router ──────────────────────────────────────────────────────────────
import { createCircuitBreaker } from '@/lib/circuit-breaker';

const claudeBreaker = createCircuitBreaker(
    (payload: TextPayload) => callClaude(payload),
    (payload: TextPayload) => callGroq(payload)  // fallback
);

const geminiBreaker = createCircuitBreaker(
    (payload: TextPayload) => callGemini(payload),
    (payload: TextPayload) => callGroq(payload)
);

export async function routeToModel(payload: TextPayload): Promise<ModelResponse> {
    // Tier 0 — RAG
    const ragHit = await callVectorSearch(payload);
    if (ragHit) return ragHit;

    // Tier 1 — Gemini
    try {
        const text = await geminiBreaker.fire(payload);
        saveToKnowledgeVault(payload, text); // fire-and-forget background embed
        return { text, model_used: `${MODEL_CONFIG.GEMINI_PRIMARY} (or groq fallback)`, tier: 1 };
    } catch (e: any) {
        console.warn(`[ModelRouter] Tier 1 failed: ${e.message}`);
    }

    // Tier 2 — Claude
    try {
        const text = await claudeBreaker.fire(payload);
        return { text, model_used: `${CLAUDE_MODEL} (or groq fallback)`, tier: 2, fallback_reason: "Gemini failed" };
    } catch (e: any) {
        console.warn(`[ModelRouter] Tier 2 failed: ${e.message}`);
    }

    // Tier 3 — Groq
    try {
        const text = await callGroq(payload);
        return { text, model_used: MODEL_CONFIG.GROQ_LLAMA, tier: 3, fallback_reason: "Tier 1+2 failed" };
    } catch (e: any) {
        console.warn(`[ModelRouter] Tier 3 failed: ${e.message}`);
    }

    // Tier 4 — Local Wisdom (never fails)
    const text = callLocalWisdom(payload.userMessage);
    return { text, model_used: "local_wisdom_kb", tier: 4, fallback_reason: "All cloud failed" };
}
