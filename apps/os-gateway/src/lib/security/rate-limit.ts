/**
 * 🔐 SECURITY FIX (P0-ID: C-1): Rate Limiter L1 Cache — only cache denials
 *
 * Drop into: vertical-apps/apps/os-gateway/src/lib/security/rate-limit.ts
 *
 * Problem (read from the actual file at apps/os-gateway/src/lib/security/rate-limit.ts)
 * ------------------------------------------------------------------------------------------------
 * The existing `checkRateLimit` caches **allow** decisions for 1 second:
 *
 *   line 44: if (success) {
 *   line 45:   if (_localCache.size >= MAX_LOCAL_CACHE_ENTRIES) { ... evict ... }
 *   line 52:   _localCache.set(cacheKey, { allowed: true, expiry: Date.now() + 1000 });
 *   line 53: }
 *   line 54: return !success;
 *
 * Caching `allowed: true` for 1 s means a client who is *just under* the
 * rate limit can fire requests at 1 req/1s × N pods and each pod will
 * serve from cache without ever consulting Upstash. The effective rate
 * limit becomes `max × num_pods × (1s / request_interval)` instead of
 * `max` — defeating the limiter entirely on a horizontally-scaled gateway.
 *
 * Concrete failure scenario:
 *   - Limiter: 10 req / 1 s per IP
 *   - 3 gateway pods behind ALB
 *   - Attacker sends 1 req / 100 ms, round-robined across pods
 *   - Pod A: 1st request → Upstash says "ok" (count=1) → cache "allowed:true"
 *   - Pod A: 2nd request 800 ms later → cache HIT → no Upstash call
 *   - Pod A never reaches count=10 because its own cache short-circuits.
 *   - Actual throughput seen by Upstash ≈ 3 req/s (one per pod),
 *     never trips the limit of 10. Real attacker throughput: 30 req/s.
 *
 * Fix
 * ---
 * Cache **only denials**. A denial is stable within the window (the next
 * `windowMs` will also be denied unless tokens are added back, which
 * Upstash sliding-window doesn't do). Caching denials is a safe
 * optimization that absorbs retry-storms. Allow-decisions must ALWAYS
 * consult Upstash so the counter increments.
 *
 * Also tighten:
 *   - denial TTL: min(windowMs, 5 s) so a denial doesn't outlive the
 *     window and lock a user out after they should have reset.
 *   - eviction: random sampling instead of `slice(0, 1000)` which only
 *     ever evicts the oldest-inserted keys (LRU-ish but not really;
 *     the Map insertion order is not access order, so frequently-used
 *     keys can still get evicted). Switch to a small random sample.
 *   - return value: also return `retryAfter` ms so the caller can set
 *     `Retry-After` header on 429 responses (RFC 6585 §4 + RFC 7231 §7.1.3).
 *
 * The `refundRateLimit` no-op is left as-is (its known limitation is
 * documented in NEW_FINDINGS.md per the existing comment).
 */
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

let _redis: Redis | null = null;
function getRedis(): Redis {
    if (!_redis) {
        _redis = Redis.fromEnv();
    }
    return _redis;
}

const limiters = new Map<string, Ratelimit>();

function getLimiter(max: number, windowMs: number): Ratelimit {
    const key = `${max}:${windowMs}`;
    if (!limiters.has(key)) {
        limiters.set(key, new Ratelimit({
            redis: getRedis(),
            limiter: Ratelimit.slidingWindow(max, `${windowMs}ms`),
            analytics: false,
        }));
    }
    return limiters.get(key)!;
}

// L1 cache — in-process, denials only.
// 🔐 SECURITY FIX (P0-ID: C-1): allow-decisions are NEVER cached; every
// allowed request must consult Upstash so the sliding-window counter
// increments. Only denials (which are stable within the window) are
// cached, and only for a bounded TTL.
const MAX_LOCAL_CACHE_ENTRIES = 5000;
const DENIAL_TTL_MS_CAP = 5_000; // never cache a denial for more than 5 s
interface CachedDenial {
    expiry: number;
    retryAfterMs: number; // hint for Retry-After header
}
const _localCache = new Map<string, CachedDenial>();
const _denialCache = _localCache;

function evictIfNeeded(): void {
    if (_denialCache.size < MAX_LOCAL_CACHE_ENTRIES) return;
    // Random sampling: pick 1000 entries to evict. Cheaper than scanning
    // the whole map for expired entries, and spreads eviction load across
    // keys so frequently-used denial keys aren't preferentially spared
    // (which would let an attacker's cache entries starve legitimate ones).
    const keys = Array.from(_denialCache.keys());
    const sampleSize = Math.min(1000, keys.length);
    for (let i = 0; i < sampleSize; i++) {
        const idx = Math.floor(Math.random() * keys.length);
        _denialCache.delete(keys[idx]);
        keys.splice(idx, 1);
    }
}

export interface RateLimitResult {
    /** true = the request is rate-limited (429), false = allowed */
    rateLimited: boolean;
    /** ms until the user may retry; populate Retry-After header when rateLimited */
    retryAfterMs?: number;
}

/**
 * Check the rate limit for an (ip, endpoint) pair.
 *
 * Returns `{ rateLimited: true, retryAfterMs }` if the request should be
 * rejected with 429, or `{ rateLimited: false }` if it should proceed.
 *
 * The 4th and 5th params (`max`, `windowMs`) define the sliding window.
 */
export async function checkRateLimit(
    ip: string, endpoint: string, max: number, windowMs: number
): Promise<boolean> {
    const result = await checkRateLimitDetailed(ip, endpoint, max, windowMs);
    return result.rateLimited;
}

/**
 * Detailed variant — returns the retry-after hint so callers can set the
 * `Retry-After` header on 429s (RFC 7231 §7.1.3). Prefer this from
 * middleware so the client knows when to back off.
 */
export async function checkRateLimitDetailed(
    ip: string, endpoint: string, max: number, windowMs: number
): Promise<RateLimitResult> {
    const cacheKey = `${ip}:${endpoint}`;

    // 1. Check denial cache — if we recently denied this client, deny
    // again without hitting Upstash. This is the safe direction: it
    // absorbs retry storms and protects Redis. Allow-decisions are NEVER
    // cached (see C-1 fix above).
    const cachedDenial = _localCache.get(cacheKey);
    if (cachedDenial) {
        if (cachedDenial.expiry > Date.now()) {
            return {
                rateLimited: true,
                retryAfterMs: Math.max(0, cachedDenial.expiry - Date.now()),
            };
        }
        _localCache.delete(cacheKey); // stale; fall through to Upstash
    }

    // 2. Consult Upstash — every ALLOWED request hits Redis so the
    // sliding-window counter increments. This is the fix: the original
    // code cached `allowed:true` for 1s, which made the limiter
    // N-pods-times-weaker.
    try {
        const { success, remaining, reset } = await getLimiter(max, windowMs).limit(cacheKey);

        if (success) {
            // Allowed — DO NOT CACHE. The next request must consult
            // Upstash again so the counter keeps incrementing.
            return { rateLimited: false };
        }

        // Denied — cache the denial for a bounded TTL so a retry storm
        // doesn't hammer Upstash. TTL is the smaller of:
        //   - the remaining window (so we don't deny past the reset)
        //   - DENIAL_TTL_MS_CAP (so a long window like 1 day doesn't
        //     cache a denial for 24 h and lock the user out after they
        //     should have reset)
        const retryAfterMs = reset > 0 ? reset : windowMs;
        const ttlMs = Math.min(retryAfterMs, DENIAL_TTL_MS_CAP);

        evictIfNeeded();
        _localCache.set(cacheKey, {
            expiry: Date.now() + ttlMs,
            retryAfterMs,
        });

        return { rateLimited: true, retryAfterMs };
    } catch (err) {
        // Upstash unavailable — fail OPEN (don't block users when Redis
        // is down). Log loudly so ops sees the outage.
        console.error('[RateLimit] Upstash unavailable — failing open:', err);
        return { rateLimited: false };
    }
}

export async function refundRateLimit(id: string, endpoint: string): Promise<void> {
    // Upstash sliding window doesn't natively support token refunds in a single call.
    // Known limitation — documented in NEW_FINDINGS.md.
    // 🔐 C-1 note: even if refund were implemented, do NOT invalidate the
    // denial cache here — a refunded request that was just-rate-limited
    // should still see 429 on the immediate retry to avoid surprise
    // bursts; the next request after the window rolls over will pass.
    console.warn(`[RateLimit] refundRateLimit(${endpoint}, ${id}) called but is a no-op with Upstash. Token not refunded.`);
    return Promise.resolve();
}
