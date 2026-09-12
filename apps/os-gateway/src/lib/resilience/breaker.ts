/**
 * Money-Route Circuit Breaker — Phase 1 chaos layer (#34, ai/approved 2026-09-10)
 *
 * Wraps the EXISTING opossum-based `createCircuitBreaker` (src/lib/circuit-breaker.ts,
 * already in production use by the AI model router) with:
 *   1. Mode awareness — `enforce` (default since the M-4 Phase-0 calibration,
 *      2026-09-12) vs `report-only` (dry-run: observe + record, never trip).
 *      The mode default implements the skeptic Round-1 requirement in its
 *      completed form: calibrate BEFORE enforcing — Phase-0 ran, the calibrated
 *      thresholds shipped (docs/chaos/breaker-thresholds.md), then the default
 *      flipped. `MONEY_ROUTE_RESILIENCE_MODE=report-only` remains the documented
 *      emergency bypass (docs/chaos/runbook.md).
 *   2. Baseline recording — every execution (either mode) feeds the Phase-0
 *      recorder so re-baselining data accrues continuously. See
 *      src/lib/resilience/report-only.ts.
 *
 * DEVIATION FROM THE APPROVED PROPOSAL (disclosed on #34 + PR, per P2/P11):
 *   The #34 debate approved adding `cockatiel@3.1.1` as a new dependency.
 *   Implementation discovered the repo ALREADY ships `opossum@^9` with a working
 *   `createCircuitBreaker` wrapper in production use (src/lib/ai/model-router.ts).
 *   P11 (boring wins / anti-reinventing) selects the in-repo standard tool over
 *   introducing a second breaker library: one breaker implementation, one
 *   telemetry vocabulary, zero new supply-chain surface, zero lockfile churn
 *   (this repo has lockfile-desync history — C-9 on #32). The approved
 *   architecture (named policies, configurable thresholds, DLQ routing,
 *   fail-on-pristine tripwires, wrap-coverage guard) is unchanged; only the
 *   dependency choice is substituted. Flagged for the skeptic verifier.
 *
 * Serverless semantics (registered on #34 r2): breaker state is per warm
 * instance. Cold starts reset to CLOSED. Durable cross-invocation state is the
 * FAILED status + reconciliation cron, both of which survive instance death.
 */

import { createCircuitBreaker } from '@/lib/circuit-breaker';
import { recordPolicySample } from './report-only';

export type ResilienceMode = 'report-only' | 'enforce';

export interface MoneyRouteBreakerOptions {
    /** Per-call timeout in ms (opossum `timeout`). Hang protection. */
    timeout: number;
    /** Minimum calls in window before trip evaluation (opossum `volumeThreshold`). */
    volumeThreshold: number;
    /** Failure percentage that opens the circuit (opossum `errorThresholdPercentage`). */
    errorThresholdPercentage: number;
    /** ms before a half-open probe is attempted (opossum `resetTimeout`). */
    resetTimeout: number;
}

export interface MoneyRouteBreaker<T = unknown> {
    readonly name: string;
    /** Mode-aware execution. report-only: direct call + record. enforce: breaker.fire + record. */
    fire(fn: () => Promise<T>): Promise<T>;
    /** True when the underlying breaker is currently OPEN (enforce mode only). */
    isOpen(): boolean;
    /** Test/ops hook: drop the lazy breaker instance so the next fire re-reads env. */
    reset(): void;
}

function readMode(): ResilienceMode {
    const raw = process.env.MONEY_ROUTE_RESILIENCE_MODE;
    // M-4 flip (2026-09-12): default is now enforce — Phase-0 calibrated first
    // (docs/chaos/breaker-thresholds.md). report-only is the documented bypass.
    return raw === 'report-only' ? 'report-only' : 'enforce';
}

/**
 * Creates a named, mode-aware money-route breaker.
 * The opossum instance is constructed lazily on the first ENFORCE-mode call,
 * so threshold env vars are read at first enforced use (and re-read after
 * `reset()`); a report-only deployment never constructs one.
 * `options` is a getter for the same reason: env is evaluated lazily, not at
 * module load (jest import hoisting would otherwise freeze defaults).
 */
export function createMoneyRouteBreaker<T = unknown>(
    name: string,
    options: () => MoneyRouteBreakerOptions
): MoneyRouteBreaker<T> {
    // Action = "invoke the dynamic fn" — one breaker per external dependency,
    // shared across that dependency's call sites (mirrors model-router usage).
    let breaker: ReturnType<typeof createCircuitBreaker<[() => Promise<T>], T>> | null = null;

    function getBreaker() {
        if (!breaker) {
            const opts = options();
            breaker = createCircuitBreaker<[() => Promise<T>], T>(
                (fn: () => Promise<T>) => fn(),
                undefined, // no opossum-level fallback: failures propagate to each
                           // call site's existing catch (retry/FAILED/DLQ handling)
                {
                    timeout: opts.timeout,
                    volumeThreshold: opts.volumeThreshold,
                    errorThresholdPercentage: opts.errorThresholdPercentage,
                    resetTimeout: opts.resetTimeout,
                }
            );
        }
        return breaker;
    }

    return {
        name,
        async fire(fn: () => Promise<T>): Promise<T> {
            const t0 = Date.now();
            if (readMode() === 'report-only') {
                // Phase-0 dry-run: never trip, never time out — observe and record.
                try {
                    const result = await fn();
                    recordPolicySample(name, true, Date.now() - t0);
                    return result;
                } catch (err) {
                    recordPolicySample(name, false, Date.now() - t0);
                    throw err;
                }
            }
            try {
                const result = await getBreaker().fire(fn);
                recordPolicySample(name, true, Date.now() - t0);
                return result;
            } catch (err) {
                recordPolicySample(name, false, Date.now() - t0);
                throw err;
            }
        },
        isOpen(): boolean {
            return breaker !== null && breaker.opened === true;
        },
        reset(): void {
            breaker = null;
        },
    };
}

/** Read an env integer with fallback — the single place thresholds enter. */
export function envInt(name: string, fallback: number): number {
    const raw = process.env[name];
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
