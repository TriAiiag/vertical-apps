import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

let _redis: Redis | null = null;
function getRedis(): Redis {
    if (!_redis) {
        try { _redis = Redis.fromEnv(); } catch { return null as any; }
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

export async function checkRateLimit(
    ip: string, endpoint: string, max: number, windowMs: number
): Promise<boolean> {
    try {
        const { success } = await getLimiter(max, windowMs).limit(`${ip}:${endpoint}`);
        return !success;
    } catch {
        console.error('[RateLimit] Upstash unavailable — failing open');
        return false; // never block users when Redis is down
    }
}

export async function refundRateLimit(id: string, endpoint: string): Promise<void> {
    // Upstash sliding window doesn't natively support token refunds in a single call.
    // We stub it here to maintain the interface without breaking compilation.
    return Promise.resolve();
}
