import { Redis } from '@upstash/redis';

let _redis: Redis | null = null;
function getRedis(): Redis {
    if (!_redis) {
        _redis = Redis.fromEnv();
    }
    return _redis;
}

/**
 * Distributed lock to prevent duplicate cron executions on serverless platforms.
 * @param key Unique identifier for the cron job
 * @param ttlSeconds How long the lock should be held (should be longer than expected max execution time)
 * @param fn The function to execute if lock is acquired
 * @returns The result of fn(), or null if lock was not acquired
 */
export async function withCronLock<T>(
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>
): Promise<T | null> {
  const redis = getRedis();
  
  try {
    const acquired = await redis.set(`cron_lock:${key}`, '1', { nx: true, ex: ttlSeconds });
    
    if (!acquired) {
      console.warn(`[CronLock] ${key} already running — skipping duplicate invocation`);
      return null;
    }
    
    try {
      return await fn();
    } finally {
      // Release lock when done (even on failure, to allow next run)
      await redis.del(`cron_lock:${key}`);
    }
  } catch (err) {
    // If Redis is completely down, log error and fail open or closed.
    // For financial jobs, fail closed is safer.
    console.error(`[CronLock] Redis error for ${key}:`, err);
    console.warn(`[CronLock] Failing CLOSED for ${key} due to Redis unavailability to prevent race conditions.`);
    return null; 
  }
}
