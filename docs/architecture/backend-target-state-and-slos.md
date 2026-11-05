# Backend Target State & SLOs — 2026-11 (WO-BF-001 Phase-0)

**Status: PROPOSAL — not measurement.** 0 real users; no baselines exist. Values activate at ≥500 journeys/week per SLI. Until then: pilot guardrails — any money/identity invariant violation freezes releases regardless of green CI. All targets marked with the instrumentation that must exist before the target is reportable.

## 1. Target architecture (delta from current state)

1. **Identity:** single canonical mapping `auth.users.id → farmers.user_id / profiles.id / customers.user_id`; all legacy `auth.uid()=id` policies deleted; `profiles.role` and `farmers.payout_kyc_status` become RPC-only-writable (REVOKE + triggers) — closes F-01/F-03.
2. **Authorization:** permissive-policy sweep complete (0 client-role `USING true` policies outside an explicit public-content allowlist); storage owner-prefix WITH CHECK on every bucket; vault buckets private.
3. **Money:** KYC gates at the actual boundary reading non-client-writable truth; activate-payout-upi with KYC conjunct + CAS + accounting; partial-unique PENDING-hold index; COD-rail/RAZORPAY-rail hold semantics unified (or fee/tip ledger entries added).
4. **Schema:** one canonical migration chain reconciled with live (post-#143 rehearsal + drift monitor with `SUPABASE_DB_URL` secret set, fail-loud, auto-PR accepted as the ongoing reconciliation mechanism); route↔live-schema contract gate in CI (route-touched columns ⊆ live information_schema snapshot).
5. **Supply chain:** branch-protection compensating control (private free-plan): mandatory PR + 2 approvals + green W1/Behavioral/Secrets lanes + no direct-to-main pushes (convention documented + CI-enforced via Merge Integrity lane; upgrade plan if repo goes public/paid).
6. **Observability:** structured logs with request-ids, Sentry wired per-route (currently governance text only — UNVERIFIED), cron outcome metrics, DLQ depth alert, weekly synthetic health summary archived.

## 2. SLO skeleton (pilot targets)

| Journey | SLI | 30-day target | Instrumentation today → needed |
|---|---|---|---|
| Sign-in (OTP) | verify 2xx; server p95; OTP delivery p95 (Twilio dep) | 99.5%; ≤1.5 s; ≤30 s | routes exist; Sentry claimed (UNVERIFIED) → per-route counters, Twilio status callbacks |
| Browse | list/detail 2xx; p95 (server-side measurement point; rural 2G client times tracked separately) | 99.5%; ≤800/500 ms | → latency percentiles per route |
| Checkout | 2xx; p95; stock-oversell = 0; duplicate-order-per-retry = 0 | 99.5%; ≤2 s; 0 bad events | jest/DB constraints → idempotency accounting, nightly invariant report |
| Payment confirm | webhook→PAID p95; dedupe violations = 0; DLQ depth/replay | p95 ≤60 s; 0; drained ≤15 min | webhook_events + dlq-monitor route → metrics export + depth alert |
| Order status | 2xx; p95; staleness ≤5 min | 99.5%; ≤800 ms | → synthetic staleness probe |
| Farmer inventory | 2xx; p95; concurrent lost-update = 0 | 99.5%; ≤2 s; 0 | → periodic two-session concurrency job |
| Payout status | view 2xx/p95; cron completion by 09:00 IST ≥99%; failed-payout visibility 100%; **KYC-gate bypass = 0** | 99.5%; ≥99%; 100%; 0 | cron routes exist → outcome metrics; ledger-assert sink (UNVERIFIED) |
| Support | create 2xx; escalation cron ≥99% | 99.5%; ≥2 s p95; ≥99% | → outcome metrics; first-response ≤24 h is a business metric, not infra SLO |

Error budget: 99.5% ⇒ 3.6 h downtime/30 d. Money paths stay at 99.5% until redundancy exists (a 99.9% target with single-region Vercel + Supabase would be a vacuous SLO).

## 3. Reliability targets

- **RPO ≤24 h** (UNVERIFIED backup tier — if PITR enabled, target ≤5 min). **RTO ≤4 h.** Quarterly restore rehearsal — **never performed** (largest reliability unknown; schedule the first before pilot).
- Queue/cron health: stuck-job detection (5-min lease exists on payout claims), dead-letter drain ≤15 min, reconciliation nightly (`ledger-assert` exists — sink UNVERIFIED).
- Capacity: k6 baseline load test (50 RPS sustained browse+checkout within p95) before pilot — none exists.

## 4. Completion gates (from WO §9, operationalized)

P0/P1 findings closed with independent evidence (HTTP-layer PoCs for F-01/02/03 on a staging clone); invariants enforced at DB AND app boundaries; migrations pass clean-install + upgrade-from-live + replay + recovery rehearsals; journeys pass integration/E2E + fault injection (DB timeout, provider timeout, duplicate webhook, worker crash, expired token, missing secret, rate limit, queue backlog); SLOs/alerts/runbooks/backup-restore operational; CI gates enforced or compensating control approved; skipped/unverified checks visible; human owner accepts residual risks and authorizes release.
