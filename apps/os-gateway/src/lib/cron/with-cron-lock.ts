import { Redis } from '@upstash/redis';

let _redis: Redis | null = null;
function getRedis(): Redis {
    if (!_redis) {
        _redis = Redis.fromEnv();
    }
    return _redis;
}

/**
 * WO-CRON-TRUTH-001 (issue #158) — the outcome of a lock-wrapped cron run.
 *
 * A bare `null` previously represented four materially different outcomes
 * (lock busy, Redis acquire failure, handler failure, release failure after
 * a completed handler). This union makes each one explicit and type-safe:
 *
 * - `completed`                  — handler ran and the lock was released.
 * - `completed-release-uncertain`— handler ran to completion, but the Redis
 *                                  DEL failed. The business value is
 *                                  PRESERVED. The TTL remains the fallback
 *                                  lock expiry; do NOT replay the handler.
 * - `skipped-lock-busy`          — another invocation holds the lock (NX
 *                                  miss). Benign skip: the handler never ran
 *                                  and this is NOT a business success.
 * - `acquire-failed`             — Redis SET failed (incl. 429 / timeout /
 *                                  connection loss) or the client could not
 *                                  be constructed. Infrastructure failure:
 *                                  never silently convert to a benign skip.
 * - `handler-failed`             — the wrapped handler threw. `error` is the
 *                                  ORIGINAL handler error (never relabeled
 *                                  as a Redis error); `releaseError`, when
 *                                  present, is secondary evidence that the
 *                                  lock cleanup also failed.
 */
export type CronLockOutcome<T> =
  | { status: 'completed'; value: T }
  | { status: 'completed-release-uncertain'; value: T; releaseError: unknown }
  | { status: 'skipped-lock-busy' }
  | { status: 'acquire-failed'; error: unknown }
  | { status: 'handler-failed'; error: unknown; releaseError?: unknown };

/**
 * Distributed lock to prevent duplicate cron executions on serverless platforms.
 * @param key Unique identifier for the cron job
 * @param ttlSeconds How long the lock should be held (should be longer than expected max execution time)
 * @param fn The function to execute if lock is acquired
 * @returns A CronLockOutcome discriminated union — see the type doc. The fail-closed
 *          execution semantics are preserved: `fn` NEVER runs unless the lock was
 *          acquired. What changes vs. the pre-fix helper is that every failure mode
 *          is now distinguishable instead of collapsing into `null`.
 */
export async function withCronLock<T>(
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>
): Promise<CronLockOutcome<T>> {
  const lockKey = `cron_lock:${key}`;

  // ── Phase 1: acquire ──────────────────────────────────────────────────────
  // Errors here (429, timeout, connection failure, missing env) are
  // infrastructure failures — surfaced distinctly, never a benign skip.
  let acquired: string | null | boolean;
  try {
    const redis = getRedis();
    acquired = await redis.set(lockKey, '1', { nx: true, ex: ttlSeconds });
  } catch (err) {
    console.error(`[CronLock] Redis ACQUIRE failed for ${key}:`, err);
    return { status: 'acquire-failed', error: err };
  }

  if (!acquired) {
    console.warn(`[CronLock] ${key} already running — skipping duplicate invocation`);
    return { status: 'skipped-lock-busy' };
  }

  // ── Phase 2: run the handler ──────────────────────────────────────────────
  // A handler exception is the HANDLER's failure — it must never be caught
  // by a catch block that labels it a Redis error, and it must not discard
  // the distinction between "work failed" and "lock infrastructure failed".
  let handlerThrew = false;
  let handlerError: unknown;
  let value: T | undefined;
  try {
    value = await fn();
  } catch (err) {
    handlerThrew = true;
    handlerError = err;
  }

  // ── Phase 3: release ──────────────────────────────────────────────────────
  // A release failure must NOT discard completed work (pre-fix: the finally
  // DEL throw landed in the outer catch and the successful result became
  // null), and must NOT mask a handler failure either.
  let releaseFailed = false;
  let releaseError: unknown;
  try {
    await getRedis().del(lockKey);
  } catch (err) {
    releaseFailed = true;
    releaseError = err;
    console.error(
      `[CronLock] Redis RELEASE failed for ${key} — completed work is preserved; ` +
      `the ${ttlSeconds}s TTL remains the fallback lock expiry:`,
      err
    );
  }

  if (handlerThrew) {
    if (releaseFailed) {
      // Primary failure = the handler error; release failure is secondary
      // evidence reported alongside, never a replacement.
      console.error(`[CronLock] release ALSO failed after handler failure for ${key}:`, releaseError);
      return { status: 'handler-failed', error: handlerError, releaseError };
    }
    return { status: 'handler-failed', error: handlerError };
  }
  if (releaseFailed) {
    return { status: 'completed-release-uncertain', value: value as T, releaseError };
  }
  return { status: 'completed', value: value as T };
}

/**
 * Flag a completed-but-release-uncertain HTTP response without disturbing it.
 *
 * The business response object is returned untouched (identity preserved —
 * the work happened and must not be replayed); this only stamps a
 * `X-Cron-Lock-Release: uncertain` header when the response allows it.
 * The console/Sentry telemetry at the call site is the durable record.
 */
export function flagReleaseUncertainResponse(value: unknown): void {
  try {
    const headers = (
      value as { headers?: { set?: (k: string, v: string) => void } } | null | undefined
    )?.headers;
    headers?.set?.('X-Cron-Lock-Release', 'uncertain');
  } catch {
    // Response already immutable — the telemetry at the call site remains
    // the release-uncertainty record.
  }
}

/**
 * AG review C2 on PR #159 — durable, route-agnostic alert for a completed
 * run whose lock release is uncertain.
 *
 * Direct routes have no withCronMonitoring persistence: before this helper,
 * the only release-uncertainty record on money-moving direct routes (payout,
 * process-refunds, release-escrow, ...) was an ephemeral stdout line plus an
 * HTTP header that Vercel Cron drops. This emits the SAME warning-level
 * Sentry capture the monitored wrapper emits, so both route families report
 * release uncertainty at parity. Never throws — alerting must not corrupt
 * the preserved business response, and a Sentry outage must not turn a
 * completed run into a failure.
 */
export async function alertReleaseUncertain(
  cronKey: string,
  releaseError: unknown
): Promise<void> {
  try {
    const Sentry = await import('@sentry/nextjs');
    Sentry.captureMessage(
      `[CronLock:${cronKey}] handler completed but Redis lock release uncertain (TTL fallback active)`,
      {
        level: 'warning',
        extra: {
          cronKey,
          releaseError:
            releaseError instanceof Error ? releaseError.message : String(releaseError),
        },
      }
    );
  } catch {
    // Sentry unavailable — the console.error at the call site remains the
    // durable stdout record.
  }
}
