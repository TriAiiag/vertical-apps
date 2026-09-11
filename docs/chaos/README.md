# Chaos Layer — Phase 1 (unhappy-path validation for money routes)

> Implements issue [#34](https://github.com/TriAiiag/vertical-apps/issues/34) (`ai/approved` 2026-09-10, 3-round debate).
> Parent debate: #32. Prerequisite gate for `ENABLE_TCS`: #35 (async payout refactor).

## What this layer is

Five unhappy-path scenarios, five tripwire specs, and a mode-aware Circuit
Breaker policy layer over the money routes' external calls:

| Scenario | Spec | Level | Protection proven |
|---|---|---|---|
| S1 lost-ack retry storm | `src/__tests__/chaos/s1-lost-ack-retry-storm.test.ts` | route + policy | webhook exactly-once under duplicate storms; RPC storm absorbed by breaker |
| S2 Redis partition mid-lock | `s2-redis-partition-mid-lock.test.ts` | unit | `withCronLock` fails CLOSED (acquire / release / held) |
| S3 third-party hang vs timeout | `s3-third-party-hang-breaker.test.ts` | policy + route | **flagship**: 15s Razorpay hang → trip → fail-fast → FAILED (DLQ-equivalent) → half-open recovery |
| S4 slow-network budget | `s4-slow-network-budget.test.ts` | route | checkout order creation bounded at the per-call budget, graceful error |
| S5 lock orphan until TTL | `s5-lock-orphan-until-ttl.test.ts` | unit + route | orphan blocks duplicates until TTL; reconciliation stale-sweep pinned |

All specs are named `*.test.ts` — **jest's `testMatch` only picks up
`*.test.ts`/`*.test.tsx`**, which is why the pre-existing
`chaos.msw.spec.ts` (`.spec.ts`) never ran in CI. It is kept untouched as the
historical record; the S1–S5 set supersedes it in coverage.

## The two modes (the Phase-0 discipline)

`MONEY_ROUTE_RESILIENCE_MODE` (default `report-only`):

- **`report-only`** — Phase-0 dry-run (skeptic r1 requirement, built in as the
  default): every policy execution is timed and recorded (`report-only.ts`),
  never tripped, never timed out. Deploy this first, harvest the p50/p95/p99
  baseline, derive thresholds (see `breaker-thresholds.md`).
- **`enforce`** — full Circuit Breaker semantics via the in-repo opossum
  wrapper (`src/lib/circuit-breaker.ts`): per-call timeout, trip after
  threshold, fail-fast when OPEN, half-open probe after `resetTimeout`.

Production should not flip to `enforce` until the Phase-0 baseline exists
(docs/chaos/breaker-thresholds.md records the derivation and cadence).

## Dependency note (P11 deviation, disclosed)

The #34 debate approved `cockatiel@3.1.1`. Implementation found the repo
already ships `opossum@^9` with `createCircuitBreaker` in production use
(AI model router). Per P11 (boring wins / anti-reinventing) the existing
library is used — one breaker implementation, one telemetry vocabulary, zero
new supply-chain surface, zero lockfile churn. Everything else follows the
approved architecture. Flagged on #34 for the skeptic verifier; revert to
cockatiel if the verifier overrules.

## Running

```bash
cd apps/os-gateway

# Full suite (default enforce-mode assertions)
npx jest src/__tests__/chaos

# The fail-on-pristine receipt (pristine-equivalent): tripwire assertions
# FAIL BY DESIGN in this mode — copy the output into the PR receipts
CHAOS_RECEIPT=report-only npx jest src/__tests__/chaos

# Wrap-coverage guard (all inventory sites still wrapped, all specs present)
node scripts/wrap-coverage-guard.mjs
```

## Ops

- Breaker-trip incident procedure: `runbook.md`
- Known gaps and their follow-up vehicles: `gap-register.md`
- Thresholds, SLO drafts, calibration procedure: `breaker-thresholds.md`
