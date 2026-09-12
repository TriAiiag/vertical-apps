/**
 * Named money-route policies — the wrap targets for Phase 1 (#34, ai/approved).
 *
 * Two policies, one per external dependency class on the money path:
 *   - `razorpayPolicy`     : Razorpay SDK calls (checkout order creation, refund
 *                             flow: fetchPayments / fetchMultipleRefund / refund)
 *   - `supabaseRpcPolicy`  : Supabase RPC writes on money routes
 *                             (claim_pending_refund, expire_unpaid_orders,
 *                              cancel_order_and_restore_stock, release_inventory)
 *
 * Threshold defaults are CALIBRATED (M-4 Phase-0, 2026-09-12 — see
 * docs/chaos/breaker-thresholds.md for the measured receipts, provenance per
 * value, and the mandatory first-production-window re-baseline).
 *
 * Env knobs (all optional; see docs/chaos/breaker-thresholds.md):
 *   MONEY_ROUTE_RESILIENCE_MODE = enforce (default since M-4) | report-only
 *   RAZORPAY_BREAKER_TIMEOUT_MS / _VOLUME_THRESHOLD / _ERROR_PCT / _RESET_MS
 *   SUPABASE_RPC_BREAKER_TIMEOUT_MS / _VOLUME_THRESHOLD / _ERROR_PCT / _RESET_MS
 */

import { createMoneyRouteBreaker, envInt, MoneyRouteBreaker } from './breaker';
import { resetRecorder } from './report-only';

export const razorpayPolicy: MoneyRouteBreaker<unknown> = createMoneyRouteBreaker('razorpay', () => ({
    // M-4 calibrated (DERIVED): debate-record p99 stand-in — the #34 r2 veto
    // scenario (UPI settlement windows reach ~11s) — × the doc's +20% margin
    // rule = 13 200 ms. Edge-probe transport path measured at p99 477 ms
    // (sandbox egress, supplementary only). Retighten after the first
    // production window — see breaker-thresholds.md.
    timeout: envInt('RAZORPAY_BREAKER_TIMEOUT_MS', 13200),
    volumeThreshold: envInt('RAZORPAY_BREAKER_VOLUME_THRESHOLD', 5),
    errorThresholdPercentage: envInt('RAZORPAY_BREAKER_ERROR_PCT', 50),
    resetTimeout: envInt('RAZORPAY_BREAKER_RESET_MS', 30000),
}));

export const supabaseRpcPolicy: MoneyRouteBreaker<unknown> = createMoneyRouteBreaker('supabase-rpc-money', () => ({
    // M-4 calibrated (RETAINED): measured SQL floor p99 = 0.33 ms (local PG16,
    // migrated schema, N=2 400) — four orders of magnitude below any defensible
    // timeout, so tightening is unjustified; production HTTP+PostgREST path is
    // unmeasurable pre-launch, so loosening is unjustified. 10 s retained; the
    // payout SLO (terminal status ≤ 5 min of claim) fits with wide margin.
    timeout: envInt('SUPABASE_RPC_BREAKER_TIMEOUT_MS', 10000),
    volumeThreshold: envInt('SUPABASE_RPC_BREAKER_VOLUME_THRESHOLD', 5),
    errorThresholdPercentage: envInt('SUPABASE_RPC_BREAKER_ERROR_PCT', 50),
    resetTimeout: envInt('SUPABASE_RPC_BREAKER_RESET_MS', 30000),
}));

/**
 * Mode-aware execution of a throwing async call through a policy.
 * Used for Razorpay SDK calls (they throw naturally). T is inferred from the
 * CALL SITE's fn (the policy itself is untyped at the instance level — one
 * shared breaker per external dependency, many call shapes).
 */
export async function fireWithPolicy<T>(
    policy: MoneyRouteBreaker<unknown>,
    fn: () => Promise<T>
): Promise<T> {
    return (policy as MoneyRouteBreaker<T>).fire(fn);
}

/**
 * Mode-aware execution of a supabase-js RPC call through a policy.
 *
 * supabase-js does NOT throw on failure — it resolves `{ data, error }`. A
 * breaker needs thrown errors to trip, so this adapter translates:
 *   - action throws when `error` is present (breaker counts it)
 *   - result unwraps back to the `{ data, error }` shape callers already
 *     destructure, so call-site diffs stay minimal
 *   - when the circuit is OPEN, resolves `{ data: null, error: { message } }`
 *     in <1ms instead of hanging on an HTTP attempt — each call site's
 *     existing error branch handles it identically to a slow failure.
 */
export async function rpcWithPolicy<T = unknown>(
    name: string,
    fn: () => Promise<{ data: T | null; error: { message?: string } | null }>
): Promise<{ data: T | null; error: { message: string; circuitOpen?: boolean } | null }> {
    try {
        const data = await (supabaseRpcPolicy as MoneyRouteBreaker<T>).fire(async () => {
            const { data, error } = await fn();
            if (error) {
                throw new Error(`[rpc:${name}] ${error.message ?? 'unknown RPC error'}`);
            }
            return data as T;
        });
        return { data, error: null };
    } catch (err: any) {
        const circuitOpen = supabaseRpcPolicy.isOpen();
        return {
            data: null,
            error: {
                message: circuitOpen
                    ? `[circuit-open:supabase-rpc-money] ${name} failed fast — RPC not attempted (${err?.message ?? 'breaker open'})`
                    : (err?.message ?? String(err)),
                circuitOpen,
            },
        };
    }
}

/** Test/ops hook: reset lazy breaker instances + Phase-0 recorder. */
export function resetMoneyRoutePolicies(): void {
    razorpayPolicy.reset();
    supabaseRpcPolicy.reset();
    resetRecorder();
}
