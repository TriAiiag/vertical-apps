# Gap Register — Chaos Layer & Multi-Layer Resilience (#34)

> Skeptic r3 (human-owner-backed) conditional approval required this
> register: the chaos layer is ONE layer of a multi-layer resilience
> architecture, and each gap carries a concrete follow-up vehicle — not
> documentation theater. The vehicles are linked; the enforcement point for
> GAP-1 is the `ENABLE_TCS` flag itself, not this file's good intentions.

## GAP-1 — Synchronous payout loop (root architectural flaw)

**Status: implemented · vehicle: issue #35 (approved) → PR on `feat/async-payout` — see docs/payout/async-payout.md**

The payout cron processed up to 50 payouts serially in one invocation
(`cron/payout/route.ts:45`), with an intra-item crash window (TCS insert +
turnover update land before the PROCESSED mark → next cycle can
double-deduct; no UNIQUE(payout_id) on `tcs_remittance_log`) and an
unprocessed tail visible to no sweeper (this cron never writes
`escrow_ledger`; `payout-reconciliation` only sweeps escrow rows).

- **Enforcement point:** `ENABLE_TCS` (env, human-controlled, default OFF —
  `feature-flags.ts:39`). The async refactor (#35) must be debated + merged
  before the flag ever flips. The flag is the gate, not this document.
- **Phase-1 relationship:** the breaker-wrapped interim explicitly does NOT
  claim to fix partial-batch loss; the reconciliation sweep is the only
  backstop and is now pinned by S5b.

## GAP-2 — No farmer-facing status channel (push notifications)

**Status: registered · vehicle: Phase-2 scope line**

DLQ routing without a farmer-visible status is incomplete: client-side S1
(the farmer retrying into an unresponsive app on 2G) is NOT solved by this
layer — only server-side S1 is. Existing primitives to build on:
`build.gradle:54` google-services plugin slot (json absent today), Sentry +
PostHog telemetry channels. `sw-geo.js:3`'s push-handling claim is a
vaporware header (59 lines, zero push code) — docs-hygiene cleanup owed.

## GAP-3 — No SLOs / error budgets

**Status: discharged in this PR · vehicle: `breaker-thresholds.md`**

Draft SLOs for payout/refund/checkout + Phase-0 calibration procedure +
re-baselining cadence shipped. Thresholds quote their source or they don't
ship; current values are marked PLACEHOLDER pending the Phase-0 baseline.

## GAP-4 — No operational runbook for breaker incidents

**Status: discharged in this PR · vehicle: `runbook.md`**

Alert routing via the existing Sentry/withCronMonitoring/dlq-monitor hooks,
manual override table (including "do NOT force-close a correctly-tripped
breaker"), DLQ drain procedures for `webhook_dead_letter` + FAILED
escrow/payout rows, PIR template.

## GAP-5 — No offline-first support in the native app

**Status: registered · vehicle: Phase-2 scope line**

Evidence-corrected (skeptic's "zero offline capability" was overstated):
offline *detection* exists (`App.tsx:120–128`, `navigator.onLine` badge) and
encrypted *storage* exists (`secure-storage.ts`, Keychain /
EncryptedSharedPreferences). The true zero is offline *action queueing* (no
workbox/IndexedDB queue). For 2G rural users the most fragile link is
phone-to-server, not server-to-Razorpay; every server-side resilience
measure is irrelevant to a request that never arrives. Phase 2 must name
offline queueing explicitly.

## Evidence corrections on the record (P2 discipline, 3 rounds running)

| Round | Skeptic literal claim | Verified reality | Substance |
|---|---|---|---|
| r2 | opossum "2.8k+ stars" | 1687 (2026-09-11) | held |
| r3 GAP-2 | push-infra grep "0 hits" | `build.gradle:54` slot + `sw-geo.js` vaporware header | held |
| r3 GAP-3 | SLO grep "0 hits" | legal SLA prose at `terms/page.tsx:175` | held |
| r3 GAP-5 | "zero offline capability" | detection + storage exist; queueing absent | held |

## Implementation deviations & deferred items (disclosed)

| Item | Decision | Why |
|---|---|---|
| `cockatiel@3.1.1` → existing `opossum@^9` | Deviation from approved pathspec, disclosed on #34 + PR | P11: the in-repo breaker (production-used by model-router) beats a second library; zero lockfile churn. Skeptic verifier may overrule. |
| Redis lock not breaker-wrapped | Deferred to phase-2 | `withCronLock` already fails closed; a breaker around the lock adds little until cross-instance trip-state (Redis-backed) is designed — same phase-2 vehicle as the serverless-semantics caveat. |
| `maxDuration` in vercel.json | Withdrawn entirely (#34 r2 veto) | Static kill switch → Circuit Breaker instead. Design constraint kept as prose: per-call timeout must sit below the platform execution ceiling with margin for the FAILED/DLQ write. |
| Cross-instance breaker state | Phase-2 candidate | Per-warm-instance state is the serverless reality; durable story is FAILED rows + reconciliation + dlq-monitor crons. |
| P12 ledger blocks for #32/#34 | Pending recorder housekeeping | Docs-only trivial class; bundled with this issue's close-out. |
