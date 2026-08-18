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

// L1 cache — in-process, 1s TTL (bounded LRU)
const MAX_LOCAL_CACHE_ENTRIES = 5000;
const _localCache = new Map<string, { allowed: boolean; expiry: number }>();

export async function checkRateLimit(
    ip: string, endpoint: string, max: number, windowMs: number
): Promise<boolean> {
    const cacheKey = `${ip}:${endpoint}`;
    const cached = _localCache.get(cacheKey);
    if (cached) {
        if (cached.expiry > Date.now()) {
            return !cached.allowed; // return isRateLimited
        }
        _localCache.delete(cacheKey); // Evict stale expired entry
    }

    try {
        const { success } = await getLimiter(max, windowMs).limit(cacheKey);
        if (success) {
            if (_localCache.size >= MAX_LOCAL_CACHE_ENTRIES) {
                // Evict oldest 20% of keys to maintain memory bounds
                const keysToEvict = Array.from(_localCache.keys()).slice(0, 1000);
                for (const key of keysToEvict) {
                    _localCache.delete(key);
                }
            }
            _localCache.set(cacheKey, { allowed: true, expiry: Date.now() + 1000 });
        }
        return !success;
    } catch {
        console.error('[RateLimit] Upstash unavailable — failing open');
        return false; // never block users when Redis is down
    }
}

export async function refundRateLimit(id: string, endpoint: string): Promise<void> {
    // Upstash sliding window doesn't natively support token refunds in a single call.
    // Known limitation — documented in NEW_FINDINGS.md.
    console.warn(`[RateLimit] refundRateLimit(${endpoint}, ${id}) called but is a no-op with Upstash. Token not refunded.`);
    return Promise.resolve();
}
