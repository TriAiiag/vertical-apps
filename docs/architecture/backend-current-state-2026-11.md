# Backend Current State — 2026-11 (WO-BF-001 Phase-0, verified)

All facts below are probe- or source-verified 2026-11-05. UNVERIFIED items are marked.

## 1. System shape

- **Apps:** `apps/os-gateway` (Next.js 15 API routes — the platform backend), `apps/JayeoneOS-Customer` (buyer frontend), `apps/JayeoneOS-Native` (farmer Android app, `.env.production` in sandbox checkouts), `apps/simu` (simulation). Repo private, default branch `main` = `902d900`.
- **Data:** Supabase Postgres (project ref ending `qmww`). Live: 97 public tables (RLS 97/97 enabled), 157 policies / 76 tables, 106 OpenAPI definitions, 5 storage buckets (4 public), pgvector 0.8.0.
- **Runtime:** Vercel production. **UNVERIFIED:** deployed commit (claimed 46 commits behind main; no deploy evidence available this round).
- **External providers:** Razorpay (payments/payouts/webhooks), Twilio (OTP/WhatsApp — trial mode restricts OTP to verified numbers), MSG91/DLT decision pending.
- **Data state:** 36 synthetic farmers (0 with `user_id` linked, 0 with id=user_id), 0 auth users, 0 COD orders, 5 escrow_ledger rows. **Product not launched.**

## 2. Identity model (verified, and its central flaw)

```
auth.users (0 rows today)
   ├─ profiles.id        (1:1, role column = admin gate-truth — F-03: owner-writable)
   ├─ farmers.user_id    (FK→auth.users; ALL 36 rows NULL — farmers currently unlinked)
   │    └─ farmers.id    (PK; legacy policies still assume auth.uid()=id — dead code)
   └─ customers.user_id  (auto-linked on signup via trigger where phone matches)
```
- Gateway farmer routes resolve identity via `withFarmerAuth` → `session.userId = auth.users.id` (with-auth.ts:71).
- PR #142's payout-setup uses the WRONG space (`.eq("id", session.userId)`); r181-app uses the right one (`.eq("user_id", …)`).

## 3. Migration ledger (the load-bearing drift fact)

| Quantity | Value |
|---|---|
| Applied in live | **80** |
| Repo main (per mirrored tree, root & apps identical count) | **87** |
| Repo versions unapplied in live | **28** (incl. `20260825000005_encrypt_bank_fields`, all `20261009+`, `20261103*`) |
| Live-applied versions NOT in repo ("orphans") | **21** (May–June 2026 bootstrap chain + `20260807001900`) → **bidirectional lineage split** |
| PR #142 adds | 4 (`20261104000000..3`) → 32 unapplied if merged |
| PR #143 | edits 10 EXISTING migration files — **all 10 are in the pending set** (no applied-file divergence from this PR) |

- Applied `20260818100000`'s current content diverges from live state (razorpay_event_id vs event_id) — historical post-apply edit or masked no-op (MIG-N11): **repo history is not a faithful record of live; parity claims must come from rehearsal, not ledger.**
- PR #143's repair is genuine for the real live-80 DB (guarded/idempotent convergence of every orphan-world object it touches; all 10 files pending-only), but the off-book policy universe beyond family_members survives (F-08) and 18/28 pending files were outside this audit's evidence cache.

## 4. Money & KYC architecture (as designed by PR #142, unmerged)

- Payout state machine: PENDING→PROCESSING→(PAID|FAILED|HELD_FOR_REVIEW); claim via `claim_payout_for_processing()` (SKIP LOCKED, 5-min lease, retry<3); settle via `settle_payout_tcs(p_payout_id, p_gross_amount, p_tcs_amount)` (9-arg, signature probe-verified p21) with KYC recheck under payout-row FOR UPDATE (gate 3b) + structured `kyc_hold` → HELD_FOR_REVIEW. **【r1 2026-11-06: the payout-row lock does NOT cover the farmers-row KYC read — race reproduced on a disposable clone (payout PROCESSED with farmer SUSPENDED); `FOR SHARE` fix verified. See correction log §C-C. Additionally `process_checkout` (checkout RPC) trusts caller-supplied money values — F-14, clone-reproduced, P0.】**
- KYC: `farmers.payout_kyc_status` (live column) + NEW `payout_kyc_verifications` audit table + `verify_farmer_payout_kyc` service-role-only RPC (all in unapplied `20261104*`). **Gate-truth column is client-writable (F-01).**
- COD: mark/undo single-transaction RPCs with replay refusal; escrow hold/release with release-once unique index (live p28); NULL-unsafe guards (PAY-N18).
- Escrow ledger: single-entry, order-scoped; Razorpay rail hold = Σ(items) (documented); COD rail hold = total_amount (asymmetric, PAY-N15); no partial-unique PENDING-hold index.
- Cron fleet (13 routes on main): payout, payout-digest, payout-reconciliation, process-refunds, release-escrow, payment-expiry, activate-payout-upi (F-07), dlq-monitor, ledger-assert, health-check, dispute-sla, escalate-tickets, data-retention, media-enforcer, followup, simulate-tick/simulation, update-prices.

## 5. CI / delivery system

- 12–14 workflows (CI incl. Playwright E2E, Behavioral Evals on real postgres:15, W1 Gate, Evals & Quality Gates, DB Security & Types Lint, Secrets Scan, Semgrep, SQL Format Ratchet, Merge Integrity, Accessibility, NPM Audit, Drift Monitor). Green on PR #142 (10), #143 (9), #146 (3 — docs-only paths filter) heads 2026-11-05. **CI has recovered** (prior "outage" claims were PAT-scope 403 conflation — OPS-N2).
- **Branch protection/rulesets cannot exist** (private repo on free plan; plan-level 403 settled by SHADOW-EF). All "gate blocks merge" claims are FALSE, not unverified. Compensating control decision = WO-9.
- Drift monitor on main: false-green (missing secret → exit 0); #142's version fails loud; post-merge it stays RED until `SUPABASE_DB_URL` set — documented in the PR.
- r181-app / r181-wf branches: 0 workflow runs (no PRs opened). All test figures for them are local-run claims, not CI-certified.

## 6. Review/workflow system (r181-wf branch, unmerged)

- A1–A11 amendments: honest in content, **0% machine-enforced** (all doc-only; SHA256SUMS discipline 4/4 exact is the best practice). Stale CI claims ×6 + ambiguous delivery wording (OPS-N2/N3) need correction before paste.

## 7. Known-UNVERIFIED ledger

Deployed commit on Vercel; Supabase backup config (RPO); per-test CI outcomes; HTTP-layer PoCs for F-01/02/03; prior-round agent-execution claims (prompt hashes verified, execution session-bound); 18/28 pending migrations outside cache; bucket contents of jayeone-vault/purity_records.
