# Breaker Thresholds & SLO Drafts — money routes (Phase 0)

> GAP-3 discharge (skeptic r3 on #34): draft SLOs enter the Phase-0
> deliverable, and breaker thresholds must quote an SLO/baseline source or
> they don't ship. This file is that source of record.

## Current state: PLACEHOLDER thresholds

The defaults below shipped with Phase 1 as **placeholders**. They are only
exercised in `enforce` mode, which is **not** the default. Nothing enforces
in production until this table is replaced by Phase-0-calibrated values.

| Policy | timeout | volumeThreshold | errorPct | resetTimeout | Env prefix |
|---|---|---|---|---|---|
| `razorpay` | 15000 ms | 5 | 50% | 30000 ms | `RAZORPAY_BREAKER_*` |
| `supabase-rpc-money` | 10000 ms | 5 | 50% | 30000 ms | `SUPABASE_RPC_BREAKER_*` |

Placeholder rationale: Razorpay regional latency legitimately reaches ~11s
during UPI settlement windows (the #34 r2 veto scenario), so the Razorpay
per-call default sits above it at 15s — a guess, to be replaced by data.

## Draft SLOs (GAP-3 deliverable — DRAFT, not yet adopted)

| Route | SLO draft | Error budget draft | Derived threshold rule |
|---|---|---|---|
| Payout (`/api/cron/payout`) | 99.5% of items reach a terminal status (PROCESSED/FAILED) within 5 min of claim | 0.5% items/quarter land in FAILED re-drive | breaker timeout ≤ p99(external call) + 20% margin |
| Refund (`/api/cron/process-refunds`) | 99.5% of refund jobs settle (COMPLETED or idempotent replay) within 15 min | 0.5% jobs/quarter ≥ 3 retries | volumeThreshold ≥ 5 (one cron batch) before trip |
| Checkout (`/api/checkout/*` via `PaymentProvider`) | 99.9% of order-creation calls resolve (success or graceful error) in < 3 s | 0.1% fail-open to the route's graceful error per month | timeout budget = SLO resolution time − route overhead |

These drafts are provisional numbers based on the debate record, **not** on
measured data. Adopting them (or replacing them) is a Phase-0 output.

## Phase-0 calibration procedure

1. Deploy with `MONEY_ROUTE_RESILIENCE_MODE=report-only` (the default — no
   action needed beyond not setting the env).
2. Let the money crons + checkout run for a representative window (≥ 1 week
   covering UPI settlement peaks; the veto's 2s→11s latency day).
3. Harvest the recorder's per-policy p50/p95/p99 + error rate:
   `formatBaseline()` in `src/lib/resilience/report-only.ts` renders the
   table. (Per warm instance — collect across instances via the log lines.)
4. Set thresholds from the table using the derived-threshold rules above.
5. Record the adopted values + SLO decision here, with date and data window.
6. Only then flip `MONEY_ROUTE_RESILIENCE_MODE=enforce`.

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
