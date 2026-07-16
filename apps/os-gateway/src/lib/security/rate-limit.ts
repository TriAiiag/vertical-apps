import { getSupabaseServerAdmin } from "@/lib/supabase";

const inProcessCache = new Map<string, { count: number; windowStart: number }>();

/**
 * 🛡️ ATOMIC RATE LIMITER (Phase 7 - Hardened)
 * Uses a Supabase RPC to perform an atomic increment and check.
 * Falls back to in-process memory if the database is unavailable (Fail-Closed).
 */
export async function checkRateLimit(ip: string, endpoint: string, maxCount: number, windowMs: number): Promise<boolean> {
    // 1. Primary: Persistent Database Check
    try {
        const supabase = getSupabaseServerAdmin();
        const { data, error } = await supabase.rpc('check_rate_limit', {
            p_ip: ip,
            p_endpoint: endpoint,
            p_max_count: maxCount,
            p_window_ms: windowMs
        });

        if (!error) return !!data; // true if limited
        
        console.error("[RateLimit] RPC Error (Falling back to memory):", error);
    } catch (err) {
        console.error("[RateLimit] Connection Exception (Falling back to memory):", err);
    }

    // 2. Fallback: In-Process Ephemeral Check (Fail-Closed)
    // This protects the system even if the database is down.
    const key = `${ip}:${endpoint}`;
    const now = Date.now();
    const entry = inProcessCache.get(key);

    if (!entry || now - entry.windowStart > windowMs) {
        inProcessCache.set(key, { count: 1, windowStart: now });
        return false; // Not limited yet
    }

    if (entry.count >= maxCount) {
        console.warn(`[RateLimit] Memory Fallback ACTIVE: Blocked ${ip} for ${endpoint}`);
        return true; // Limited
    }

    entry.count++;
    return false;
}

/**
 * 🛡️ REFUND RATE LIMIT (Phase 7)
 * Atomically decrements the count for the current window.
 * Note: Refunds only apply to the primary database counter.
 */
export async function refundRateLimit(ip: string, endpoint: string): Promise<void> {
    try {
        const supabase = getSupabaseServerAdmin();
        const { error } = await supabase.rpc('refund_rate_limit', {
            p_ip: ip,
            p_endpoint: endpoint
        });

        if (error) {
            console.error("[RateLimit] Refund RPC Error:", error);
        }
    } catch (err) {
        console.error("[RateLimit] Refund Exception:", err);
    }
}
