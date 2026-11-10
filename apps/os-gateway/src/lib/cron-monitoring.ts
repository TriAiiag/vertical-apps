/**
 * lib/cron-monitoring.ts — Cron wrapper for heartbeat tracking + Sentry capture
 *
 * 🔐 SECURITY FIX (O-2, AUDIT-CORRECTED 2026-09-03):
 *   Baseline: Phase-7 zip version. Their design was sound (verified:
 *   requireCronSecret exists at route-guards.ts:171, @sentry/nextjs is
 *   declared in package.json, imports all resolve, file compiles clean).
 *   Changes in this corrected version:
 *     1. Start-row status is 'running' — the zip's code inserted
 *        'partial' while its own design comment and the 20260825000009
 *        CHECK constraint say the start row is 'running'. ('partial'
 *        happened to also pass the CHECK, so it was not fatal — but a
 *        crash between start and completion now leaves a truthful
 *        'running' tombstone instead of a misleading 'partial'.)
 *     2. checkCronHealth's interval table is aligned with vercel.json —
 *        the zip's table contradicted the ACTUAL schedules for 6+ crons
 *        (e.g. dispute-sla assumed 1h but runs every 6h; media-enforcer
 *        assumed 24h but runs every 30 min; process-refunds assumed 1h
 *        but runs daily). Wrong intervals → constant false STALE alerts
 *        → alert fatigue → the monitor gets ignored. The 2× threshold
 *        only works if the "expected" interval is the real one.
 *     3. The 13-cron list is corrected against the 15 route dirs /
 *        13 vercel.json entries: `simulate-tick` (every 5 min — the
 *        highest-frequency cron) was unmonitored, and `dlq-monitor`
 *        was listed but never scheduled in vercel.json (dead cron —
 *        this bundle registers it; see corrected vercel.json).
 *     4. Meta-cron durability: checkCronHealth is wrapped by the same
 *        monitoring it audits (see api/cron/health-check/route.ts), so
 *        a dead health-check itself shows up as a stale cron.
 *
 * UNWIRED-NO-MORE: the Phase-7 zip shipped this library with ZERO route
 * consumers (6th "storage without consumers" recurrence in this
 * engagement). This bundle wires two canonical exemplars:
 *   • api/cron/health-check/route.ts  (the meta-cron, hourly)
 *   • api/cron/dlq-monitor/route.ts   (the worst 200-on-ERROR offender)
 * The remaining crons wrap identically — see WIRING-GUIDE in the bundle
 * README. Until a route is wrapped, its rows simply never appear in
 * cron_runs, and the health check honestly reports "NEVER RUN".
 *
 * OPEN SOURCE PRIMITIVES:
 *   - Sentry SDK (@sentry/nextjs, declared in os-gateway package.json)
 *   - Supabase service_role client (existing)
 *   - Custom wrapper (this) — no extra library needed
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireCronSecret } from '@/lib/security/route-guards';

interface CronResult {
    success: boolean;
    /**
     * WO-CRON-TRUTH-001 (issue #158) — optional run-outcome classification
     * for truthful cron_runs rows. The table's CHECK constraint
     * (20260825000009) only allows ('running','success','failed','partial'),
     * so a distinct 'skipped'/'release-uncertain' STATUS cannot be persisted
     * without a schema change (out of scope). Instead the safe existing
     * value 'partial' is used plus structured telemetry in `metadata.outcome`
     * and a human-readable `error_message`. A separately scoped proposal can
     * widen the CHECK if a distinct status is ever wanted.
     */
    outcome?: 'skipped_lock_busy' | 'completed_release_uncertain';
    [key: string]: any;
}

/**
 * Chair correction R327.4 on PR #159 — secondary diagnostics for a cron_runs
 * write that Supabase RESOLVED with an error. PostgREST returns ordinary
 * database errors (permission, constraint, missing column, server-side
 * query error) as `{ data: null, error }` rather than rejecting, so an
 * uninspected return value silently swallows them. This alert mirrors
 * alertReleaseUncertain's C2 pattern: warning-level Sentry capture plus
 * structured stdout (code / message / details / hint — the PostgrestError
 * fields, defensively typed). NEVER throws, so monitoring degradation can
 * never replace the business outcome or the original handler error.
 */
async function alertCronRunsPersistDegraded(
    cronName: string,
    stage: 'start-insert' | 'completion-update' | 'failure-update',
    err: unknown
): Promise<void> {
    const e = (err ?? {}) as Record<string, unknown>;
    const structured = {
        code: typeof e.code === 'string' ? e.code : null,
        message: typeof e.message === 'string' ? e.message : String(err),
        details: typeof e.details === 'string' ? e.details : null,
        hint: typeof e.hint === 'string' ? e.hint : null,
    };
    console.warn(
        `[Cron:${cronName}] cron_runs ${stage} returned an error — monitoring degraded, business outcome unaffected:`,
        JSON.stringify(structured)
    );
    try {
        const Sentry = await import('@sentry/nextjs');
        Sentry.captureMessage(
            `[Cron:${cronName}] cron_runs ${stage} failed — monitoring degraded`,
            {
                level: 'warning',
                extra: { cronName, stage, ...structured },
            }
        );
    } catch {
        // Sentry unavailable — the console.warn above is the durable record.
    }
}

/**
 * Wraps a cron handler with monitoring: records to cron_runs table,
 * captures errors to Sentry, returns appropriate HTTP status.
 */
export async function withCronMonitoring(
    cronName: string,
    req: NextRequest,
    handler: () => Promise<CronResult>
): Promise<NextResponse> {
    // 1. Verify cron secret
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const supabase = getSupabaseServerAdmin();
    const startedAt = new Date().toISOString();

    // 2. Record start ('running' — see correction note #1 above)
    //    Chair correction R327.4 on PR #159: supabase-js resolves ORDINARY
    //    PostgREST database errors as { data: null, error } — it does NOT
    //    reject — so the returned error must be inspected or a failed
    //    start-row write is silently treated as success. Transport faults
    //    can still reject. POLICY (C4, made explicit per R327.4): a
    //    monitoring-row failure NEVER blocks handler execution — the
    //    business run proceeds and the failure is recorded as secondary
    //    evidence; it is never counted as a successful monitor write.
    let runId: string | number | undefined;
    try {
        const { data: runRecord, error: insertError } = await supabase
            .from('cron_runs')
            .insert({
                cron_name: cronName,
                status: 'running',
                started_at: startedAt,
            })
            .select('id')
            .single();
        if (insertError) {
            await alertCronRunsPersistDegraded(cronName, 'start-insert', insertError);
        } else {
            runId = runRecord?.id;
        }
    } catch (insertErr) {
        console.error(
            `[Cron:${cronName}] Failed to insert cron_runs start row — handler executes anyway (monitoring degraded):`,
            insertErr
        );
    }

    try {
        // 3. Execute the actual cron logic
        const result = await handler();

        // 4. Record completion
        //    WO-CRON-TRUTH-001: a lock-busy skip or a completed-but-release-
        //    uncertain run must never be conflated with a business success.
        //    Schema limit documented on CronResult.outcome — distinctness
        //    lives in metadata.outcome + error_message, status stays within
        //    the existing CHECK values.
        if (runId) {
            const outcome = result.outcome;
            // AG review C4 on PR #159: a cron_runs persistence blip must NEVER
            // escape the happy path — an escaping DB error would flip a
            // COMPLETED business run into the catch block below (HTTP 500 +
            // 'failed' row), inviting scheduler retries of work that already
            // happened (duplicate payment/payout risk). Monitoring
            // degradation is secondary evidence, never the primary outcome.
            try {
                const { error: updateError } = await supabase
                    .from('cron_runs')
                    .update({
                        status: outcome ? 'partial' : (result.success ? 'success' : 'partial'),
                        completed_at: new Date().toISOString(),
                        rows_affected: result.processed || result.rowsAffected || 0,
                        error_message:
                            outcome === 'skipped_lock_busy'
                                ? 'skipped: concurrent invocation holds the lock (benign — no business work performed)'
                            : outcome === 'completed_release_uncertain'
                                ? 'handler completed; Redis lock release failed — TTL fallback active'
                                : undefined,
                        // AG review G-3 on PR #159: MERGE the outcome into any
                        // handler-provided metadata instead of clobbering it —
                        // the handler's diagnostic fields survive alongside the
                        // outcome classification.
                        metadata: outcome
                            ? {
                                  ...(result.metadata && typeof result.metadata === 'object' && !Array.isArray(result.metadata)
                                      ? (result.metadata as Record<string, unknown>)
                                      : {}),
                                  outcome,
                              }
                            : (result.metadata ?? undefined),
                    })
                    .eq('id', runId);
                // Chair R327.4: a PostgREST error on the completion write
                // RESOLVES — without this branch a permission/constraint/
                // query failure is silently discarded as if the row landed.
                if (updateError) {
                    await alertCronRunsPersistDegraded(cronName, 'completion-update', updateError);
                }
            } catch (persistErr) {
                console.error(
                    `[Cron:${cronName}] Failed to persist cron_runs completion — business outcome preserved:`,
                    persistErr
                );
            }
        }

        // 4b. WO-CRON-TRUTH-001: "alert appropriately" for a completed run
        //     whose lock release is uncertain — warning level (the business
        //     work DID complete; the alert is about lock hygiene). A benign
        //     lock-busy skip stays silent to avoid alert fatigue.
        if (result.outcome === 'completed_release_uncertain') {
            try {
                const Sentry = await import('@sentry/nextjs');
                Sentry.captureMessage(
                    `[Cron:${cronName}] handler completed but lock release uncertain (TTL fallback)`,
                    { level: 'warning', extra: { runId } }
                );
            } catch {}
        }

        // 5. Return appropriate status
        // 🔐 O-2 FIX: Return non-200 on partial failure
        // AG review G-4 on PR #159: monitored routes must carry the same
        // X-Cron-Lock-Release header the direct routes stamp via
        // flagReleaseUncertainResponse — release uncertainty is visible on
        // BOTH 200 (work done, TTL fallback) and 207 (work done + partial
        // internal failure) responses.
        const response = NextResponse.json(result, { status: result.success ? 200 : 207 }); // Multi-Status on partial
        if (result.outcome === 'completed_release_uncertain') {
            response.headers.set('X-Cron-Lock-Release', 'uncertain');
        }
        return response;

    } catch (error: any) {
        // 6. Record failure
        // AG review C4 on PR #159: the failure-path persistence must not
        // throw either — an escaping DB error would bypass the Sentry capture
        // (step 7) and replace the ORIGINAL handler error with an
        // infrastructure error before the 500 response below.
        if (runId) {
            try {
                const { error: failureUpdateError } = await supabase
                    .from('cron_runs')
                    .update({
                        status: 'failed',
                        completed_at: new Date().toISOString(),
                        error_message: error?.message || String(error),
                    })
                    .eq('id', runId);
                // Chair R327.4: same resolved-error contract on the failure
                // write — secondary diagnostics only, the ORIGINAL handler
                // error stays the reported primary failure.
                if (failureUpdateError) {
                    await alertCronRunsPersistDegraded(cronName, 'failure-update', failureUpdateError);
                }
            } catch (persistErr) {
                console.error(
                    `[Cron:${cronName}] Failed to persist cron_runs failure row — original error still reported:`,
                    persistErr
                );
            }
        }

        // 7. Capture to Sentry
        try {
            const Sentry = await import('@sentry/nextjs');
            Sentry.captureException(error, {
                tags: { cron: cronName },
                extra: { runId },
            });
        } catch {
            console.error(`[Cron:${cronName}] Failed to capture to Sentry:`, error);
        }

        // 8. 🔐 O-2 FIX: Return 500 (NOT 200) so Vercel can alert
        console.error(`[Cron:${cronName}] FAILED:`, error?.message || error);
        return NextResponse.json(
            { success: false, error: error?.message || 'Cron failed' },
            { status: 500 }
        );
    }
}

/**
 * Meta-cron: check if any cron hasn't succeeded in 2× its expected interval.
 * Run this every hour (registered in vercel.json as /api/cron/health-check)
 * to detect stuck crons.
 *
 * Interval table ALIGNED WITH vercel.json (correction note #2) — see the
 * // line-comment table below (kept out of this block comment because
 * verbatim cron schedules like "star-slash-30 star star star star" contain
 * the sequence that terminates block comments early — a parse hazard this
 * audit hit and fixed in its own file).
 *
 * Notes:
 *   simulate-tick was unmonitored in the zip (every 5 min — the
 *   highest-frequency cron). dlq-monitor was listed but never scheduled
 *   in vercel.json (dead cron — this bundle registers it; see the
 *   corrected vercel.json).
 */
// Interval table (verbatim vercel.json schedule → expected max interval):
//   payout                "0 4 star star star"   daily        → 24h
//   payout-reconciliation "0 5 star star star"   daily        → 24h
//   process-refunds       "0 2 star star star"   daily        → 24h
//   data-retention        "0 1 star star star"   daily        → 24h
//   dispute-sla           "0 star/6 star star"   6-hourly     →  6h
//   escalate-tickets      "0 star star star"     hourly       →  1h
//   followup              "0 9 star star star"   daily        → 24h
//   media-enforcer        "star/30 star star"    30-minutely  →  1h
//   payment-expiry        "star/15 star star"    15-minutely  →  1h
//   ledger-assert         "0 star/4 star star"   4-hourly     →  4h
//   activate-payout-upi   "0 3 star star star"   daily        → 24h
//   update-prices         "0 0 star star star"   daily        → 24h
//   simulate-tick         "star/5 star star"     5-minutely   →  1h  ← was unmonitored
//   dlq-monitor           (hourly, REGISTERED BY THIS BUNDLE — previously
//                          absent from vercel.json)                →  1h
//   payout-digest         "0 13 star star star"   daily (GH-Actions
//                          digest lane, cron-scheduler.yml)        → 24h
export async function checkCronHealth(): Promise<CronResult> {
    const supabase = getSupabaseServerAdmin();
    const crons = [
        { name: 'payout', maxIntervalHours: 24 },
        { name: 'payout-reconciliation', maxIntervalHours: 24 },
        { name: 'process-refunds', maxIntervalHours: 24 },
        { name: 'data-retention', maxIntervalHours: 24 },
        { name: 'dispute-sla', maxIntervalHours: 6 },
        { name: 'escalate-tickets', maxIntervalHours: 1 },
        { name: 'followup', maxIntervalHours: 24 },
        { name: 'media-enforcer', maxIntervalHours: 1 },
        { name: 'payment-expiry', maxIntervalHours: 1 },
        { name: 'ledger-assert', maxIntervalHours: 4 },
        { name: 'activate-payout-upi', maxIntervalHours: 24 },
        { name: 'update-prices', maxIntervalHours: 24 },
        { name: 'simulate-tick', maxIntervalHours: 1 },
        { name: 'dlq-monitor', maxIntervalHours: 1 },
        // A1 (issue #55): daily WhatsApp escrow-release digest — 13:00 UTC
        // lane in cron-scheduler.yml; the route is withCronMonitoring-wrapped
        // so its cron_runs rows exist from day one (unlike release-escrow,
        // which predates the wrapper and has no rows to monitor).
        { name: 'payout-digest', maxIntervalHours: 24 },
    ];

    const alerts: string[] = [];

    for (const cron of crons) {
        const { data: lastRun } = await supabase
            .from('cron_runs')
            .select('status, started_at, completed_at')
            .eq('cron_name', cron.name)
            .order('started_at', { ascending: false })
            .limit(1)
            .single();

        if (!lastRun) {
            alerts.push(`${cron.name}: NEVER RUN — no cron_runs entry exists`);
            continue;
        }

        if (lastRun.status === 'failed') {
            alerts.push(`${cron.name}: LAST RUN FAILED at ${lastRun.started_at}`);
            continue;
        }

        // A 'running' row older than 2× the interval is a crashed/tombstoned
        // execution — flag it as such (sharper than the zip's silent skip).
        const hoursSinceRun = (Date.now() - new Date(lastRun.started_at).getTime()) / (1000 * 60 * 60);
        if (lastRun.status === 'running' && hoursSinceRun > 1) {
            alerts.push(
                `${cron.name}: STUCK IN 'running' since ${lastRun.started_at} ` +
                `(${hoursSinceRun.toFixed(1)}h ago) — handler crashed before completion`
            );
            continue;
        }
        if (hoursSinceRun > cron.maxIntervalHours * 2) {
            alerts.push(
                `${cron.name}: STALE — last ran ${hoursSinceRun.toFixed(1)}h ago ` +
                `(expected every ${cron.maxIntervalHours}h)`
            );
        }

        // AG review G-2 on PR #159 — BUSINESS-WORK staleness, orthogonal to
        // the row-recency check above. WO-CRON-TRUTH-001's partial rows are
        // written on EVERY scheduled invocation (skips included) with
        // started_at = NOW(), so measuring recency from the newest row can
        // never catch a chronic lock-busy skip loop: the newest row is
        // always fresh. A chronically skipped cron therefore reported 100%
        // healthy. Staleness of actual business work must be measured from
        // the last run that genuinely completed (status = 'success').
        const { data: lastSuccess } = await supabase
            .from('cron_runs')
            .select('started_at')
            .eq('cron_name', cron.name)
            .eq('status', 'success')
            .order('started_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (!lastSuccess) {
            alerts.push(
                `${cron.name}: NO SUCCESSFUL RUN EVER — every recorded run is ` +
                `partial/failed (chronic skip or failure; last row at ${lastRun.started_at})`
            );
        } else {
            const hoursSinceSuccess =
                (Date.now() - new Date(lastSuccess.started_at).getTime()) / (1000 * 60 * 60);
            if (hoursSinceSuccess > cron.maxIntervalHours * 2) {
                alerts.push(
                    `${cron.name}: STALE BUSINESS WORK — last successful run was ` +
                    `${hoursSinceSuccess.toFixed(1)}h ago (expected every ${cron.maxIntervalHours}h); ` +
                    `recent invocations are skipping or failing`
                );
            }
        }
    }

    if (alerts.length > 0) {
        // Capture to Sentry for alerting
        try {
            const Sentry = await import('@sentry/nextjs');
            Sentry.captureMessage(`Cron health check: ${alerts.length} alert(s)`, {
                level: 'error',
                extra: { alerts },
            });
        } catch {}
    }

    return {
        success: alerts.length === 0,
        alerts,
        checked: crons.length,
    };
}
