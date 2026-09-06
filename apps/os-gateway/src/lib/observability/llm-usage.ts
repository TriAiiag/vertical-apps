import { getSupabaseServerAdmin } from "@/lib/supabase";

/**
 * 🔐 SECURITY FIX (MK-3, AUDIT-CORRECTED 2026-09-03): llm_usage_events
 * writer. The Phase-7 zip created the TABLE (good migration) but shipped
 * ZERO writers — table 20260825000010 was pure "storage without
 * consumers" (6th recurrence of that pattern in this engagement):
 *
 *   • dashboard/page.tsx READS llm_usage_events (quota bar) → 404s
 *     before the migration, reads EMPTY FOREVER after it
 *   • the free-tier cap TRIGGER only fires on INSERT — and nothing
 *     inserts → the 500k-token/month cap is decorative
 *
 * This helper is the missing write path. Design constraints:
 *   1. FAIL-OPEN: telemetry must never break the AI call it measures.
 *      Every failure is swallowed after a single console.warn.
 *   2. Fire-and-forget: callers do NOT await accounting on the hot path
 *      (the anthropic-client wiring calls this without await).
 *   3. user_id is nullable — system-level events (no user) skip the
 *      free-tier cap trigger by design (see migration note §4).
 */

export interface LlmUsageEvent {
    model: string;
    inputTokens?: number;
    outputTokens?: number;
    userId?: string | null;
    costInPaise?: number;
    requestId?: string;
}

export async function logLlmUsage(event: LlmUsageEvent): Promise<void> {
    try {
        const supabase = getSupabaseServerAdmin();
        const input = Math.max(0, Math.floor(event.inputTokens ?? 0));
        const output = Math.max(0, Math.floor(event.outputTokens ?? 0));

        // tokens_used is a GENERATED column (input+output) — do NOT write it.
        // Writing it would raise "cannot insert into generated column".
        await supabase.from('llm_usage_events').insert({
            model: event.model,
            input_tokens: input,
            output_tokens: output,
            user_id: event.userId ?? null,
            cost_in_paise: Math.max(0, Math.floor(event.costInPaise ?? 0)),
            request_id: event.requestId ?? null,
        });
    } catch (err: any) {
        // Fail-open by design (constraint 1). One warn, never a throw.
        console.warn('[llm-usage] Failed to record LLM usage event:', err?.message || err);
    }
}
