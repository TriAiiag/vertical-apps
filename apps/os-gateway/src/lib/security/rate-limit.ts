import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const redis = Redis.fromEnv();

const limiters = new Map<string, Ratelimit>();

function getLimiter(max: number, windowMs: number): Ratelimit {
    const key = `${max}:${windowMs}`;
    if (!limiters.has(key)) {
        limiters.set(key, new Ratelimit({
            redis,
            limiter: Ratelimit.slidingWindow(max, `${windowMs}ms`),
            analytics: false,
        }));
    }
    return limiters.get(key)!;
}

export async function checkRateLimit(
    ip: string, endpoint: string, max: number, windowMs: number
): Promise<boolean> {
    // Bypass for simulations
    if (process.env.IS_SIMULATION === 'true' || ip === '::1' || ip === '127.0.0.1') {
        return false;
    }
    const { success } = await getLimiter(max, windowMs).limit(`${ip}:${endpoint}`);
    return !success; // true = should block
}

export async function refundRateLimit(ip: string, endpoint: string): Promise<void> {
    // Upstash sliding window doesn't support refunds easily. 
    // This is kept for backward compatibility with security-service.ts.
    console.debug(`[RateLimit] Refund requested for ${ip}:${endpoint}, but not supported by Upstash sliding window.`);
}
