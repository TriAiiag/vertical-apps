import { withRetry } from "./ai-utils";
import { logLlmUsage } from "../observability/llm-usage";

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";

/**
 * 🔐 SECURITY FIX (MK-3 wiring, audit 2026-09-03): directAnthropicFetch is
 * the shared LLM chokepoint for the flagship routes (companion/chat,
 * diagnose — verified imports on feat/phase-6-compliance @ 425282d).
 * The Anthropic response carries `usage: { input_tokens, output_tokens }`
 * which this client previously DISCARDED (`data.content?.[0]?.text` only).
 *
 * One instrumentation point here covers every consumer of this client —
 * no per-route edits needed. Telemetry is fire-and-forget and fail-open
 * (see lib/observability/llm-usage.ts) so it can never break an AI call.
 *
 * NOT YET INSTRUMENTED (registered follow-up): gemini calls made via the
 * GoogleGenerativeAI SDK directly in routes, groq-client, sov-stack
 * ensemble members. Same one-liner pattern applies at each.
 */
export async function directAnthropicFetch(
    systemPrompt: string,
    userMessage: string,
    modelStr = "claude-3-5-sonnet-20241022",
    temperature = 0.5,
    maxTokens = 1500
): Promise<string> {
    return withRetry(async () => {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-key": ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
            },
            body: JSON.stringify({
                model: modelStr,
                max_tokens: maxTokens,
                temperature: temperature,
                system: systemPrompt,
                messages: [{ role: "user", content: userMessage }],
            }),
        });

        if (!res.ok) throw new Error(`Anthropic Raw Fetch Failed: ${res.status}`);
        
        const data = await res.json();

        // 🔐 MK-3: record token usage (fire-and-forget, fail-open).
        if (data?.usage) {
            void logLlmUsage({
                model: modelStr,
                inputTokens: data.usage.input_tokens,
                outputTokens: data.usage.output_tokens,
            });
        }

        return data.content?.[0]?.text || "";
    });
}
