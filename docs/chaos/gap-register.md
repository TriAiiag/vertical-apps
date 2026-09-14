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

**Status: fixed · vehicle: M-5 push foundation (issue #51, PR feat/m5-push-offline) · closed 2026-09-13**

DLQ routing without a farmer-visible status is incomplete: client-side S1
(the farmer retrying into an unresponsive app on 2G) is NOT solved by this
layer — only server-side S1 is. Existing primitives to build on:
`build.gradle:54` google-services plugin slot (json absent today), Sentry +
PostHog telemetry channels. `sw-geo.js:3`'s push-handling claim was a
vaporware header (59 lines, zero push code) — docs-hygiene cleanup owed.

**M-5 closure receipt:** the push foundation shipped — `fcm_tokens` table
+ `sync_fcm_token` RPC (service-role only), `/api/notifications/register`
(session-authenticated, rate-limited), `NotificationSender` (WhatsApp
bedrock + FCM overlay), triggers wired at `order-persister` and
`cron/release-escrow`, and the consolidated root `sw.js` with a raw push
handler. The `sw-geo.js` vaporware file is DELETED (absorbed into the
consolidated SW — geofence contract preserved verbatim); the
`build.gradle:54` google-services slot remains open and rides M-5b (native
Capacitor push, deferred per P8 — farmers register via the web store
until then). Gap closed for the web surface; native remains a declared
deferred scope line.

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

## GAP-5 — No production harvest path for the Phase-0 recorder

**Status: fixed · vehicle: `GET /api/chaos/baseline` harvest route (skeptic Turn 6 clearance) · found by the M-4 calibration run (2026-09-12)**

`formatBaseline()` (report-only.ts) has zero callers in production code; the
`/api/chaos/baseline` route its header promised does not exist (same
docs-vs-code pattern GAP-2 flagged on `sw-geo.js`). With M-1's cron lanes
live, production samples accrue into per-warm-instance memory and are never
rendered — the production-window form of Phase-0 cannot complete even once
real traffic exists. M-4 therefore ran the harness form (local PG16 + edge
probe; receipts in breaker-thresholds.md).

**Fix (2026-09-13, skeptic Turn 6 directive):** the route now exists —
`GET /api/chaos/baseline`, guarded by `requireCronSecret` (timing-safe
bearer + audit-log on failure; CRON_SECRET chosen over service_role because
the route is read-only with zero DB access), deliberately NOT registered in
vercel.json (operator-invoked on-demand — a manual harvest must not write
cron_runs rows or pollute the cron health lanes). It renders the structured
rows (`getBaseline()`) and the markdown table (`formatBaseline()`) with the
scope disclosure the serverless reality requires: `scope:
"per-warm-instance"`, `instance_uptime_s` (the honest measurement-window
length), and buffer fill vs capacity. Non-destructive by design — GET never
clears the ring buffer. The per-warm-instance limitation itself is unchanged
(cross-instance caveat stands): a fleet baseline means fanning harvests
across warm instances; the structured-log vehicle remains the phase-2
candidate. The P0-5 tripwire (phase0-calibration.test.ts) now catches this
docs-vs-code class on every CI run. NOTE (register hygiene, disclosed not
fixed): this register carries two distinct "GAP-5" entries — offline-first
(above) and this harvest path. Renumbering would churn the audit trail the
issue comments reference; the arbiter owns that call.

## GAP-6 — `expire_unpaid_orders` RPC missing from the migration tree (P0)

**Status: fixed · vehicle: `20260913000000_expire_unpaid_orders.sql` (skeptic Turn 5 clearance, PR pending verification) · found by the M-4 calibration run (2026-09-12)**

No migration file creates `expire_unpaid_orders`; the payment-expiry cron
(M-1 fast lane, */15) calls it via `rpcWithPolicy`. Every fresh/rebuilt
environment (CI behavioral evals with DB, supabase reset, new deployments)
lacks the function; the route fails red on the RPC error (honest failure —
NOT the round-10 false-green pattern that hid claim_pending_refund's drop).
Production state unverifiable from the Proposer seat; the drift monitor's
ledger is the arbiter. The M-4 calibration environment (vanilla PG16 +
tolerant migration apply) doubles as RPC contract-existence validation and
will catch this class on every re-run.

**Fix receipt (2026-09-13):** recreated zero-arg (the route's exact call
shape) against the *current* state vocabulary — the legacy v39.0 body's
`AWAITING_PAYMENT`/`PAYMENT_EXPIRED`/`EXPIRED` literals exist in no current
CHECK constraint; a verbatim port would have matched zero rows silently.
Recreation restores reserved inventory, releases the coupon reservation
(`reserved` → `expired`, closing a second silent leak: checkout counts
non-expired reservations against `max_uses` and nothing ever flipped them),
and flips the order to `CANCELLED` + `FAILED` — which makes a late
payment-verify fail cleanly with 409 via its existing optimistic lock.
Root cause documented in docs/consolidation/inventory.md (row 33: the
consolidation inventory claimed INCLUDE, contents never carried). Class
guard added: P0-4 in `phase0-calibration.test.ts` asserts every
`rpcWithPolicy` money RPC has a CREATE in the migration tree.
