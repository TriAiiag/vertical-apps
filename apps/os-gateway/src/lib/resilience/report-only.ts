/**
 * Phase-0 report-only recorder — the calibration artifact producer (#34).
 *
 * Skeptic Round 1 (2026-09-10) required: "Before enforcing maxDuration on any
 * money route, we must run the suite in dry-run/report-only mode to establish
 * the p99 baseline." This module is that recorder. Every policy execution in
 * EITHER mode feeds `recordPolicySample`; `formatBaseline()` renders the
 * p50/p95/p99 + error-rate table that Phase-0 turns into
 * docs/chaos/breaker-thresholds.md's calibrated values (SLO derivation per
 * GAP-3). In-memory by design: samples live per warm instance.
 *
 * GAP-5 CLOSED (2026-09-13, skeptic Turn 6 clearance): the harvest route
 * this header historically promised now exists — GET /api/chaos/baseline
 * (CRON_SECRET-guarded, read-only) renders both the structured rows
 * (getBaseline) and the markdown table (formatBaseline). Scope remains
 * per-warm-instance: samples live in this process's memory, so a fleet
 * baseline fans harvests across warm instances (structured-log vehicle
 * still the phase-2 candidate). The M-4 calibration ran the harness form
 * (local PG + edge probes, receipts in breaker-thresholds.md).
 */

interface Sample {
    name: string;
    ok: boolean;
    ms: number;
}

const samples: Sample[] = [];
export const MAX_SAMPLES = 5000;

export function recordPolicySample(name: string, ok: boolean, ms: number): void {
    if (samples.length >= MAX_SAMPLES) samples.shift();
    samples.push({ name, ok, ms });
}

/** GAP-5 harvest-route companion: how full the ring buffer currently is. */
export function sampleCount(): number {
    return samples.length;
}

function percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
}

export interface PolicyBaseline {
    name: string;
    count: number;
    failures: number;
    errorRatePct: number;
    p50: number;
    p95: number;
    p99: number;
}

export function getBaseline(): PolicyBaseline[] {
    const byName = new Map<string, Sample[]>();
    for (const s of samples) {
        const list = byName.get(s.name) ?? [];
        list.push(s);
        byName.set(s.name, list);
    }
    return Array.from(byName.entries())
        .map(([name, list]) => {
            const sorted = list.map((s) => s.ms).sort((a, b) => a - b);
            const failures = list.filter((s) => !s.ok).length;
            return {
                name,
                count: list.length,
                failures,
                errorRatePct: list.length === 0 ? 0 : Math.round((failures / list.length) * 1000) / 10,
                p50: percentile(sorted, 50),
                p95: percentile(sorted, 95),
                p99: percentile(sorted, 99),
            };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}

/** Renders the Phase-0 baseline table (markdown) — the calibration artifact. */
export function formatBaseline(): string {
    const rows = getBaseline();
    if (rows.length === 0) return 'Phase-0 baseline: no samples recorded yet.';
    const header = '| policy | calls | failures | error% | p50 (ms) | p95 (ms) | p99 (ms) |';
    const sep = '|---|---|---|---|---|---|---|';
    const body = rows
        .map(
            (r) =>
                `| ${r.name} | ${r.count} | ${r.failures} | ${r.errorRatePct} | ${r.p50} | ${r.p95} | ${r.p99} |`
        )
        .join('\n');
    return `Phase-0 report-only baseline (${new Date().toISOString()}):\n${header}\n${sep}\n${body}`;
}

/** Test hook — clear the recorder between specs. */
export function resetRecorder(): void {
    samples.length = 0;
}
