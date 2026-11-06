# Backend Invariants & State Machines — 2026-11 (WO-BF-001 Phase-0)

Verified against live probes + source at exact heads. Each invariant: statement → enforcement point → current status (with finding refs).

## 1. Identity & tenancy

| INV | Statement | Enforcement | Status |
|---|---|---|---|
| I-1 | Farmer row resolved via `farmers.user_id = auth.users.id` | route layer | **BROKEN in PR #142/main payout-setup** (uses `farmers.id`) — fixed in r181-app (F-04) |
| I-2 | Role truth (`profiles.role`) mutable only by admins | none | **BROKEN** (F-03: owner-writable column + unrestricted ALL policy) |
| I-3 | KYC gate-truth (`farmers.payout_kyc_status`) mutable only via audited door | none | **BROKEN** (F-01) — PR #142 builds the audited door but leaves the window open |
| I-4 | Tenant isolation on reads | RLS | **PARTIAL**: owner policies correct on orders/products/payouts; 27 permissive policies break it on 24 tables (F-02) — 【r1: the ACTIVE anonymous-read subset is 21 tables (census committed); `customers` member is authenticated-qualified (latent)】 |
| I-5 | Family membership via invitation only | #143 chain (pending) | **FIXED by #143** (owner-manages-members + member-reads-own; forged INSERT/UPDATE blocked; live-tested) |
| I-6 | 【r1 NEW】 Farmer order visibility derivable from real checkout writes | "Farmer reads orders" policy keyed on `orders.farmer_id` | **BROKEN (F-15)**: no writer populates the column → policy vacuous for real orders; multi-farmer orders unrepresentable; app route compensates via service-role derivation (authorization outside RLS) |

## 2. Money & payout state machines

```
Order:    CREATED → (RAZORPAY|COD) → PAID | COD_PENDING → COD_PAID | PARTIALLY_REFUNDED | REFUNDED | CANCELLED
Escrow:   (none) → ESCROW_HOLD(PENDING) → RELEASED | REFUND-queued
Payout:   PENDING → PROCESSING → PAID | FAILED(retry<3) | HELD_FOR_REVIEW → (admin) PENDING|REJECTED
KYC:      UNVERIFIED → VERIFIED | REJECTED | SUSPENDED  (only via verify RPC — intended)
COD undo: COD_PAID --(≤24h, holds≥1)--> COD_PENDING (atomic, one-shot)
```

| INV | Statement | Enforcement | Status |
|---|---|---|---|
| M-1 | No money to unverified/suspended identity (use-time) | claim JOIN + settle gate 3b + release hold + admin approve | **Design-sound; input-poisoned** (F-01). ~~Settle recheck has ms-window (PAY-N19: add FOR SHARE on farmers read)~~ **【r1: race REPRODUCED on clone (payout PROCESSED with farmer SUSPENDED); `FOR SHARE` fix verified effective → WO-3 must-fix; release-time read needs the same + a recurring quarantine sweeper】** |
| M-2 | Claim exactly-once, single claimer | SKIP LOCKED + 5-min lease + replay gate | **HOLDS** (PoT-verified; t2 concurrency test exists) |
| M-3 | Settlement conservation: net = gross − tcs; tcs ≤ gross | RPC asserts | **HOLDS** (PoT-1) |
| M-4 | Release-once per order | unique partial index `uq_escrow_release_per_order` (live) + existence check | **HOLDS** |
| M-5 | ≤1 PENDING hold per order | writer discipline only — index absent (live p28; #142 creates none) | **GAP (P3)**: add partial unique index |
| M-6 | COD counted exactly once; undo atomic + non-replayable | single-tx RPCs + guard chain | **HOLDS** (PoT-3 I1); NULL-rail fail-open at RPC (PAY-N18, test pin locks it — QA-N3); `legacy_no_hold` unreachable post-backfill (PAY-N14, population=0) |
| M-7 | Refund/release serialization | status guards | **HOLDS** (PARTIALLY_REFUNDED refused at release) |
| M-8 | Integer paise everywhere on touched paths | types + evals | **HOLDS** (NUMERIC-holding-paise smell noted) |
| M-9 | Webhook replay-safe | `webhook_events` dedupe (live) | **HOLDS** (processed_webhooks orphaned but UNIQUE-constrained) |
| M-10 | Idempotent admin review (double-click/concurrent) | transition-guarded update + 409 | **HOLDS** |
| M-11 | Escrow ledger reconcilable | ledger rows | **PARTIAL (PAY-N15)**: COD-rail HOLD=total_amount vs RELEASE=Σitems; fees/tip never ledgered (documented as unallocated on Razorpay rail) |
| M-12 | Payout destination changes only for verified farmers, exactly once, atomically | activate-payout-upi cron | **BROKEN (F-07)**: no KYC check, no CAS, no accounting |
| M-13 | KYC audit append-only | RLS default-deny (non-service roles) | **HOLDS for anon/authenticated**; service-role/owner can rewrite (accepted trust boundary, P3) |
| M-14 | KYC evidence non-empty + attributable | none | **BROKEN (PAY-N13)**: `p_evidence DEFAULT '{}'` |
| M-15 | 【r1 NEW】 Canonical order pricing + payment-state transitions owned by the database, not the caller | none — `process_checkout` trusts caller-supplied `p_total_amount`/`price_locked`/`p_payment_status` | **BROKEN (F-14, clone-reproduced)**: SECURITY DEFINER RPC granted to `authenticated` persists fabricated totals/prices/PAID; webhook amount-reconciliation skipped for already-PAID; downstream release/payout amounts inherit the fabrication |

## 3. Data & schema

| INV | Statement | Status |
|---|---|---|
| D-1 | Repo migration chain reproduces live | **BROKEN** (bidirectional split 28/21; MIG-N11) — #143 repairs mechanics for live-80; parity via rehearsal only |
| D-2 | Applied migration files immutable | **HELD by #143** (all 10 edited files pending-only); historical violation exists (`20260818100000`) |
| D-3 | Mirrored migration trees byte-identical | **HOLDS** (10/10 + 4/4 sha256-verified both PRs) |
| D-4 | Route queries ⊆ live schema | **BROKEN** (F-04: `*_encrypted` absent live; tests validate vs repo chain, not live) |
| D-5 | Every FK indexed | **PARTIAL** (MIG-N2: orders.farmer_id FK without index) — 【r1: MIG-N2's index step SUPERSEDED by the F-15 design decision (derive ownership via `order_items → products.farmer_id` or a normalized relation; do not index/populate the column pending that decision)】 |
| D-6 | Owner-policy identity spaces consistent | **PARTIAL** (dead `auth.uid()=id` policies on farmers; scan_reviews farmer_id domain mixing — MIG-N7) |

## 4. API/runtime

| INV | Statement | Status |
|---|---|---|
| A-1 | Query failure ≠ fake zero | **HOLDS in r181-app** (fail-loud taxonomy); r180 candidates violated (rejected) |
| A-2 | Masked financial fields never echo raw/ciphertext | **HOLDS in r181-app GET** (length-guard + direct mask calls); POST `bank_ifsc_masked` unguarded (API-N4); pr142/main leak ≤4-char legacy + raw IFSC (SHADOW-N5) |
| A-3 | Alerts after commit, not lost | **PARTIAL** (after-commit ✓; no outbox — API-N3) |
| A-4 | Caller authenticated for farmer data | **BROKEN end-to-end** (F-05: frontend sends no Authorization) |
| A-5 | Error responses leak no PII/secrets | **HOLDS mostly** (DB error reflection at 3 sites, P3) |

## 5. Test invariants (what tests must prove — the mutation table)

Guards with NO failing test on removal: F-01 path (G11 — no RLS test touches farmers), cron `kyc_hold` handling (G8/QA-N6), verify-RPC evidence guard (G7 — guard absent, PAY-N13). COD RPCs: text-pins only (QA-N4). Strongest-in-class: settle KYC race t6 (design-verified on repo chain; suite not CI-wired — F-09), family RLS 5-test suite (CI-wired, green). Full mutation table: SEAT-F report §1.
