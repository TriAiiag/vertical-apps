import { Redis } from '@upstash/redis';
import { randomBytes } from 'node:crypto';

let _redis: Redis | null = null;
function getRedis(): Redis {
    if (!_redis) {
        _redis = Redis.fromEnv();
    }
    return _redis;
}

/**
 * WO-CRON-FENCE-002 (issue #160) — atomic compare-and-delete release script.
 *
 * Evaluated server-side by Redis as ONE atomic operation:
 *   stored value == ARGV[1] (this runner's owner token) → DEL, return  1
 *   stored value != ARGV[1] (a later runner owns the lease) → return -1
 *   key absent (lease expired, no successor)                  → return  0
 *
 * Return -1 and 0 are both SAFE NO-OPS: nothing is deleted in either case,
 * so a stale runner can NEVER remove a lock owned by a later runner.
 */
const COMPARE_AND_DELETE_SCRIPT = `local v = redis.call("GET", KEYS[1])
if v == ARGV[1] then
  return redis.call("DEL", KEYS[1])
elseif v then
  return -1
else
  return 0
end`;

/**
 * WO-CRON-TRUTH-001 (issue #158) — the outcome of a lock-wrapped cron run.
 *
 * A bare `null` previously represented four materially different outcomes
 * (lock busy, Redis acquire failure, handler failure, release failure after
 * a completed handler). This union makes each one explicit and type-safe:
 *
 * - `completed`                  — handler ran and the lock was released
 *                                  (or, after WO-CRON-FENCE-002, safely
 *                                  released as a no-op because this run's
 *                                  lease had already expired or been
 *                                  superseded — see the release phase).
 * - `completed-release-uncertain`— handler ran to completion, but the Redis
 *                                  release COMMAND failed (rejection/
 *                                  timeout). The business value is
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

  // WO-CRON-FENCE-002: this run's unique owner token. The token becomes the
  // lock VALUE, and release deletes the key only when the stored value still
  // equals this token — a stale runner (TTL expired, lease superseded) can
  // never delete a later runner's live lock. 128 bits from node:crypto; no
  // new dependency.
  const ownerToken = randomBytes(16).toString('hex');

  // ── Phase 1: acquire ──────────────────────────────────────────────────────
  // Errors here (429, timeout, connection failure, missing env) are
  // infrastructure failures — surfaced distinctly, never a benign skip.
  // NX + TTL acquisition semantics are unchanged; only the VALUE differs
  // (owner token instead of the shared constant '1').
  let acquired: string | null | boolean;
  try {
    const redis = getRedis();
    acquired = await redis.set(lockKey, ownerToken, { nx: true, ex: ttlSeconds });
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

  // ── Phase 3: release (owner-token-safe compare-and-delete) ────────────────
  // WO-CRON-FENCE-002 (issue #160): release replaces the unconditional DEL
  // with ONE atomic Lua compare-and-delete — the key is deleted only when its
  // current value equals THIS run's owner token. A release command FAILURE
  // still must NOT discard completed work (pre-fix: the finally DEL throw
  // landed in the outer catch and the successful result became null), and
  // must NOT mask a handler failure either. A release NO-OP (lease expired or
  // superseded) is NOT a failure: nothing was deleted, nothing was created,
  // and the business result stands.
  //
  // NOT guaranteed (accepted residual, issue #160 §7): the owner token does
  // not STOP an already-running stale handler whose TTL expired — a later
  // runner may overlap it. This is not full fencing of downstream business
  // side effects; the -1 diagnostics below are the observable overlap signal.
  let releaseFailed = false;
  let releaseError: unknown;
  let leaseSuperseded = false;
  try {
    const released = Number(
      await getRedis().eval(COMPARE_AND_DELETE_SCRIPT, [lockKey], [ownerToken])
    );
    if (released === -1) {
      leaseSuperseded = true;
      console.warn(
        `[CronLock] ${key}: lease SUPERSEDED at release — a later runner now ` +
        `holds the lock this run's ${ttlSeconds}s TTL no longer covers. This ` +
        `release was a safe no-op (the successor's lease was NOT deleted). ` +
        `Possible overlapping execution — verify the TTL exceeds the ` +
        `handler's max duration.`
      );
    } else if (released !== 1) {
      console.warn(
        `[CronLock] ${key}: lease already expired at release (no successor ` +
        `observed) — safe no-op, nothing deleted or created. Consider a TTL ` +
        `longer than the handler's max duration.`
      );
    }
  } catch (err) {
    releaseFailed = true;
    releaseError = err;
    console.error(
      `[CronLock] Redis RELEASE failed for ${key} — completed work is preserved; ` +
      `the ${ttlSeconds}s TTL remains the fallback lock expiry:`,
      err
    );
  }
  if (leaseSuperseded) {
    // Observable overlap evidence at warning level (same channel discipline
    // as alertReleaseUncertain). Never throws; never alters the outcome.
    await alertLeaseSuperseded(key);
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
 * WO-CRON-FENCE-002 (issue #160) — durable, route-agnostic alert for overlap
 * evidence: this run completed, but its lease had been SUPERSEDED by a later
 * runner before release (TTL too short for the handler's duration). The
 * successor's lease was NOT deleted; the alert exists because a superseded
 * lease is the observable signature of a mutual-exclusion lapse. Warning
 * level (the work completed; the concern is lock hygiene / possible overlap).
 * Never throws — alerting must not corrupt the preserved business response.
 */
export async function alertLeaseSuperseded(cronKey: string): Promise<void> {
  try {
    const Sentry = await import('@sentry/nextjs');
    Sentry.captureMessage(
      `[CronLock:${cronKey}] lease SUPERSEDED at release — a later runner holds ` +
      `the lock; this release was a safe no-op (possible overlapping execution)`,
      {
        level: 'warning',
        extra: { cronKey },
      }
    );
  } catch {
    // Sentry unavailable — the console.warn at the call site remains the
    // durable stdout record.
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
