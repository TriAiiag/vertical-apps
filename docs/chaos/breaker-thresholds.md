# Breaker Thresholds & SLO Drafts — money routes

> GAP-3 discharge (skeptic r3 on #34): draft SLOs enter the Phase-0
> deliverable, and breaker thresholds must quote an SLO/baseline source or
> they don't ship. This file is that source of record.
>
> **M-4 Phase-0 calibration: COMPLETE (2026-09-12).** This table is now
> empirical (with per-value provenance below), and `MONEY_ROUTE_RESILIENCE_MODE`
> defaults to `enforce`. Skeptic Turn 4 directive executed in four steps:
> baseline run → p50/p95/p99 collection → PLACEHOLDER replacement → flag flip.

## Calibrated thresholds (replaces the PLACEHOLDER table)

| Policy | timeout | volumeThreshold | errorPct | resetTimeout | Provenance | Env prefix |
|---|---|---|---|---|---|---|
| `razorpay` | 13 200 ms | 5 | 50% | 30 000 ms | timeout DERIVED · rest CARRIED | `RAZORPAY_BREAKER_*` |
| `supabase-rpc-money` | 10 000 ms | 5 | 50% | 30 000 ms | timeout RETAINED (measured floor) · rest CARRIED | `SUPABASE_RPC_BREAKER_*` |

**Provenance key** (every value ships with its source or it doesn't ship):

- **DERIVED** — `razorpay` timeout: the debate-record p99 stand-in — the #34 r2
  veto scenario (UPI settlement windows legitimately reach ~11 s) — × this
  file's own margin rule (+20%) = 13 200 ms. Tightened from the 15 000 ms
  placeholder, which sat *above* the rule's ceiling.
- **MEASURED (local PG)** — `supabase-rpc-money` SQL floor: p50 0.032 ms /
  p95 0.068 ms / p99 0.332 ms (worst-RPC p99) across the wrapped money RPCs,
  N = 2 400 calls on a fully-migrated vanilla PostgreSQL 16 (48/51 migration
  files; 3 postgis/vector/geo skips, recorded in the boot receipt). Four
  orders of magnitude below any defensible timeout → tightening is
  unjustified; the production HTTP+PostgREST+network path is unmeasurable
  pre-launch (M-2 vendor-blocked) → loosening is unjustified. 10 000 ms
  retained; the payout SLO (terminal status ≤ 5 min of claim) fits with wide
  margin.
- **MEASURED (edge probe, supplementary)** — `razorpay` transport path:
  p50 424.9 ms / p95 456.5 ms / p99 476.9 ms / max 514.7 ms, N = 100
  unauthenticated HTTPS round-trips to `api.razorpay.com` (HTTP 401 — public
  endpoint; authenticated-API latency is not measurable without vendor keys).
  Sandbox egress, TLS-dominant; NOT production egress. Signal only — it
  confirms the transport path is milliseconds against a budget of seconds,
  leaving the 11 s settlement-tail scenario as the governing constraint.
- **CARRIED** — volumeThreshold 5 (the SLO draft rule: one cron batch before
  trip evaluation); errorPct 50% and resetTimeout 30 000 ms (carried defaults —
  no data contradicts them; re-baseline at the first production window).

## Phase-0 measured receipts

### supabase-rpc-money — SQL-level (local PG16, migrated schema, empty DB)

Side-effect-free invocations (nonexistent-uuid lookups / empty-table scans),
single-statement autocommit calls mirroring the PostgREST one-RPC-per-request
shape; percentile math replicates `report-only.ts`:

| rpc | calls | failures | p50 (ms) | p95 (ms) | p99 (ms) |
|---|---|---|---|---|---|
| claim_pending_refund | 300 | 0 | 0.032 | 0.041 | 0.051 |
| cancel_order_and_restore_stock | 300 | 0 | 0.052 | 0.068 | 0.156 |
| release_inventory | 300 | 0 | 0.032 | 0.040 | 0.080 |
| find_releaseable_orders | 300 | 0 | 0.039 | 0.051 | 0.332 |
| release_escrow_for_order | 300 | 300* | — | — | — |
| mark_holds_of_refunded_orders | 300 | 0 | 0.032 | 0.039 | 0.071 |
| claim_payout_for_processing | 300 | 0 | 0.033 | 0.040 | 0.047 |
| settle_payout_tcs | 300 | 300* | — | — | — |

\* error-path only: both raise defensively on nonexistent ids
(`order … not found` / `payout … not found`) — contract-existence validation,
not latency samples. Success-path latency for those two requires seeded
lifecycle data; their lookups run the same empty-table plan shape as the six
measured siblings, so the policy floor stands.

### razorpay — transport-path edge probe (sandbox egress, supplementary)

| probe | calls | http | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) |
|---|---|---|---|---|---|---|
| razorpay-edge-401 | 100 | 401 | 424.9 | 456.5 | 476.9 | 514.7 |

Phase breakdown (single call): dns 7 ms · tcp 146 ms · tls 287 ms · ttfb 457 ms.

### Calibration findings (surfaced by the run, registered in gap-register.md)

1. **GAP-6 / P0: `expire_unpaid_orders` does not exist** in any migration
   file — the payment-expiry cron (M-1 fast lane, */15) calls a function the
   migration tree never creates. Every fresh/rebuilt environment lacks it;
   the route fails red (honest error — not the round-10 false-green pattern).
   Fix vehicle: separate migration PR pending skeptic clearance.
2. **GAP-5: the Phase-0 recorder has no production harvest path** —
   `formatBaseline()` has zero callers; the `/api/chaos/baseline` route its
   header promises does not exist. Production samples accrue per warm
   instance and are never rendered. This is why M-4 ran the harness form.
   **Closed 2026-09-13** (skeptic Turn 6 clearance): the route now exists —
   CRON_SECRET-guarded, read-only, per-instance scope disclosed in the
   response body; P0-5 tripwire guards the docs↔code contract.

## Draft SLOs (GAP-3 deliverable — DRAFT, not yet adopted)

| Route | SLO draft | Error budget draft | Derived threshold rule |
|---|---|---|---|
| Payout (`/api/cron/payout`) | 99.5% of items reach a terminal status (PROCESSED/FAILED) within 5 min of claim | 0.5% items/quarter land in FAILED re-drive | breaker timeout ≤ p99(external call) + 20% margin |
| Refund (`/api/cron/process-refunds`) | 99.5% of refund jobs settle (COMPLETED or idempotent replay) within 15 min | 0.5% jobs/quarter ≥ 3 retries | volumeThreshold ≥ 5 (one cron batch) before trip |
| Checkout (`/api/checkout/*` via `PaymentProvider`) | 99.9% of order-creation calls resolve (success or graceful error) in < 3 s | 0.1% fail-open to the route's graceful error per month | timeout budget = SLO resolution time − route overhead |

Adoption status: still draft. The 13 200 ms razorpay timeout applies the
first rule against the debate-record p99 stand-in; formal SLO adoption
remains a first-production-window output.

## Phase-0 calibration procedure

**M-4 execution (2026-09-12) — harness form, per skeptic Turn 4.** The
original production-window form below assumed deployable money traffic; with
M-2 vendor-blocked no such traffic exists, so the directive adapted Phase-0
into baseline tests:

1. Boot vanilla PostgreSQL 16 (user-space), stub supabase-isms, apply the
   full migration tree tolerantly (skips recorded) — doubles as RPC
   contract-existence validation (found GAP-6).
2. Probe every wrapped money RPC: N = 300 side-effect-free calls each,
   p50/p95/p99 via the recorder's own percentile math.
3. Probe the Razorpay transport path: N = 100 public-endpoint HTTPS
   round-trips + phase breakdown.
4. Apply the derived-threshold rules; ship values with per-value provenance
   (this file); flip the mode default to `enforce` in the same change.
5. Re-verify: chaos suite S1–S5 (enforce + report-only receipt modes),
   wrap-coverage guard, doc↔code drift tripwire (`phase0-calibration.test.ts`).

**First-production-window re-baseline (MANDATORY):**

1. Deploy with `MONEY_ROUTE_RESILIENCE_MODE` unset (= enforce, calibrated).
2. Harvest via `GET /api/chaos/baseline` (Bearer CRON_SECRET) — the GAP-5
   vehicle now exists — or the first manual window once real money traffic
   exists — collecting ≥ 1 week covering UPI settlement peaks (the veto's
   2 s→11 s latency day). The harvest is PER-WARM-INSTANCE: fan calls out
   across warm instances and aggregate the per-instance windows (record the
   instance count); the structured-log vehicle remains the phase-2 upgrade
   path.
3. Replace every DERIVED/CARRIED value with MEASURED production p99-derived
   values; record window, sample sizes, and instance count here.
4. Until then, the 13 200 ms razorpay timeout is the debate-record-derived
   ceiling — if the skeptic prefers the wider 15 000 ms placeholder until
   production data exists, that is a one-line revert with no other coupling.

## Re-baselining cadence

- Every quarter, or after any payment-provider/regional-infrastructure change.
- If the error budget is exhausted two cycles in a row, re-derive thresholds
  before raising them — a loosened threshold must be justified by a fresh
  baseline, not by fatigue (skeptic r3's misconfigured-breaker warning).

## Serverless semantics (carried from #34 r2)

In-process breaker state is per warm instance; cold starts reset to CLOSED.
The durable story is: FAILED status rows + the `payout-reconciliation` cron
+ the `dlq-monitor` cron — all of which survive instance death. Cross-instance
shared trip-state (Redis-backed) is registered in `gap-register.md` as a
phase-2 candidate, not silently assumed.
