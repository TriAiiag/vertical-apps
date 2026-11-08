# Z r301 — #147 master register update (R301 append; Gemini dedupe; D1–D8 + dependency graph)

**Dispatch:** GPT Chair R301 (#103 comment 6725455668) + #147 cross-link 6725458678: append the adjudication to the existing register, deduplicate Gemini's findings into established IDs, update D1–D8 and the dependency graph, prepare bounded work-package deltas only. No broad audit, no new live probes, no implementation.
**Baseline:** unchanged `main@a4a0d08ecd253e103c412325aa8a7fe1fc31e8f3` (R301 re-verified; this round re-pinned the census worktree to the same SHA — zero drift). Register of record: r299 refresh @ `63c0f71` (§1–§15) + prior Phase-0 bundle @ `61f731b`.

---

## 1. R301 adjudication — appended to the register (binding)

1. **Acceptance:** Z r299 = current SHA-bound Phase 0/1 recovery register and planning baseline (not a security certification); Gemini's report = substantive independent omission challenge; Z r300 = accepted with its four corrections, the D→A upgrade (F-4/N-GEM-3) and the I-1 refinement (N-GEM-1). Broad-audit/omission-debate turn **closed**; no new general audit commissioned.
2. **Binding provenance discipline (register-wide rule):** Gemini's findings are author-only (4 requested shadows 429-unavailable); Z r300 was a single-orchestrator source pass, not a multi-agent debate or live-DB re-probe; Z r299's three subagent reviews are same-model-family and must not be described as cross-model independent validation; all live-DB-dependent claims retain the evidence class of the Chair probes they quote. This rule is now part of the register's labelling contract.
3. **P0 set confirmed:** F-01 (client-writable `farmers.payout_kyc_status`), F-02 (broad permissive/world-read policy class), F-03 (`profiles.role` self-elevation) remain the three P0 launch blockers; **#148 contains no RLS/table-policy/grant remediation and does not close them**; PR descriptions and green CI are not evidence of closure.
4. **P0 refinements recorded (no new IDs):** R301 §2-1..7 restates the identity spine principle (Auth UID = who; `farmers.user_id` = binding; `farmers.id` = surrogate/child-FK), confirms N-GEM-1 with the E.164-vs-bare-10-digit refinement, downgrades "takeover" to a conditional future hazard (owner confirms no end-user release), folds the wrong-ID-domain routes into the acceptance-suite requirement, and records the OTP role issue as role-integrity/misclassification — **not** arbitrary admin escalation (enum excludes `admin`). Role-simulation exposure figures stand for the tested project state; HTTP/Data-API negative-control proof remains outstanding; the 27-vs-33 policy counts must not be merged into one figure.
5. **Legal corrections (register lens 4 input):** DPDP 2023 — §12 = correction & erasure (not §13); §13 = grievance redressal; commencement notification G.S.R. 843(E) of 13-Nov-2025 phases §§11–17 to **13-May-2027**; §16 = transfers outside India, not a blanket special-consent rule. Erasure absence (F-2) is a product/readiness gap, not a proven current breach. Counsel must determine actual current obligations.
6. **Ops wording corrections:** DLQ — manual drain procedure EXISTS (`docs/chaos/runbook.md` §4); the confirmed gap is no automated drain/replay and no effective page on success-with-dead-letters. Bundle files = deploy bloat/repository hygiene (secret-pattern scan clean; not a guarantee). Architecture = repair + targeted re-architecture (REPLACE unjustified); BFF claim partially refuted (client direct Supabase use confined to Auth/Storage).
7. **Exit conditions:** R301 authorizes issue-comment documentation + read-only/design deliverables only; implementation transition requires a separate owner-approved work package (exact SHA, scope, positive/negative tests, clean-install/upgrade/replay evidence, caller inventory, rollback, named approver, stop conditions). Release gates unchanged (real PostgreSQL **and** Data-API tests, migration ledger reconciliation, staging integration, backup/restore rehearsal, owner UAT approval). Main remains unprotected — owner action.

## 2. Gemini dedupe map — established register IDs only (no duplicates created)

| Gemini ID | Subject | Register ID (evidence class) | R301 anchor |
|---|---|---|---|
| I-1 | OTP verify duplicate farmer rows | **N-GEM-1** (r300 refinement: silent duplicate, error discard `auth/otp/verify/route.ts:86-98`) | R301 §2-2 |
| I-2 | Legacy-row phone binding hazard | #145 identity register (human gate; conditional future hazard — no actual takeover claimed) | R301 §2-3, §3 |
| I-3 | Wrong ID domain (3 routes) | F-04 family (identity-space) — now explicitly incl. payout-setup caller-supplied path | R301 §2-4 |
| I-4 | Body-selected role at OTP verify | **N-GEM-2** (role-integrity/misclassification; service-role bypass of trigger guard) | R301 §2-5 |
| I-5 | Phone recycle/deprovisioning absent | #151 lifecycle register (matrix: `phone`, no recycle path) | R301 §3/§5 |
| I-6 | Simulation seed → storefront surface | #151 disclosure register (class E carried; no storefront filter found) | R301 §3 |
| F-1 | Consent representation authority | consent-authority item (r300 correction: `consent_log` EXISTS; `farmers.consent_*` live-only, unsynchronized) | R301 §2-8 |
| F-2 | Right-to-erasure absence | erasure/readiness gap (DPDP §12 correction applied) | R301 §2-10 |
| F-3 | Retention scope narrow | retention register (only `advisory_logs` + `farm-media` covered) | R301 §2-13 |
| F-4 | Unmasked public trace name | **N-GEM-3** (upgraded D→A by r300, incl. "Sovereign Farmer" fallback) | R301 §2-9 |
| F-5 | Committed bundle files | deploy bloat (r300: secret-scan clean) | R301 §2-16 |
| F-6 | AI processing consent coverage | AI-flow register — all flows UNVERIFIED | R301 §2-11 |
| F-7 | `orders/track` phone-only lookup | #151 matrix (customers/orders rows; low content leak) | — (subsumed) |
| O-1 | DLQ monitor without drain | DLQ ops item (R301 wording correction applied) | R301 §2-12 |
| O-2 | No backup/restore/RPO/RTO runbook | continuity register (lens 7 = E) | R301 §2-13 |
| O-3 | pg_cron GUC partial-rotation silent failure | **N-GEM-4** | R301 §2-13 |
| O-4 | HELD payout ageing unmonitored | payout-ops register (partially inspected) | R301 §2-13 |
| O-5 | Shared admin credential, no per-human audit | admin-attribution register — **machine-census extension this round: no `admin_actions` table exists in either SQL tree**; app writes to `admin_overrides`/`system_logs`/`mosaic_audit_logs` with no committed CREATE TABLE | R301 §2-13 |
| O-6 | Checkout idempotency optional | checkout register (client retry behaviour unverified) | R301 §2-14 |
| Arch | BFF partial refutation | architecture disposition (repair + targeted re-architecture) | R301 §2-15 |

Gemini's §5 human-decision table is carried into the #151 matrix §G gates (R301-corrected), not duplicated here.

## 3. D1–D8 — post-R301 status

| # | Decision | R301 disposition | New status |
|---|---|---|---|
| D1 | Merge/integration order | R301 §4 proposed sequence (below, §4) — explicitly **not merge authorization**; #142/#148 conflict resolved as **one coherent contract**, not cherry-picking | adjudicated-as-sequence; slot order inside sequence preserved |
| D2 | KYC config-vs-use gate (F-06) | "Preserve the KYC config gate until the payout activation cron is secured; owner ratification of the conditional-C policy remains required" | carried, Chair-confirmed |
| D3 | #150 disposition | **HOLD** with named release conditions: WO-10 allowlist↔workflow sync, main-HEAD reassertion, staging prerequisite, rollback/forward-fix strategy, owner approval | held, conditions itemized (N-150-1→WO-10; N-150-2→HEAD reassertion; N-150-3→staging+rollback) |
| D4 | #149 adoption | Keep draft; correct A–E map, task-tiered bootstrap, variable bench, amendment rule, human Agronomist authority; **#103-tail bootstrap line not removed without explicit owner approval** | adjudicated: corrections enumerated; adoption deferred |
| D5 | CUSTODY-1 (#146) | Remains open; payout candidate not an authoritative review input until committed bytes ↔ handoff hash reconciled | confirmed open |
| D6 | NF-8/NF-9 money fixes | WO-10/WO-11 may progress as **bounded documentation/design work** where dependencies permit | WO-11 design prep authorized (no code) |
| D7 | Branch protection on main | R301 records main unprotected; owner action required; CI success is not a server-enforced barrier | confirmed NEEDS-HUMAN (owner), Chair-recorded |
| D8 | #145 reconciliation scope | R301 §3 binding constraints: no phone-only bind, no auto-backfill, no row-mapping inference, quarantine preconditions (exact env, owner-authorized backup, dry-run mapping, FK/CASCADE model, separate approval) | confirmed, constraints restated |

## 4. Dependency graph — updated to R301 sequence

**R301 proposed sequence (supersedes r299 §12 ordering where different):**
WO-0 P0 trust-truth containment design + red-first verification → **#152 migration/environment reconciliation** (row-by-row 87-local/80-remote, historical blob proof, live catalog mapping, explicit seed policy — no remote repair/push/reset) → **#143 chain repair rehearsal** → owner-ratified KYC decision + **#142/#148 COD-route reconciliation (one coherent contract)** → #142/#148 integration proof → **#145 identity-spine implementation package** + human-gated data disposition → **#151 FDATG policy matrix** + legal/human decisions → fresh staging/UAT only after owner cost approval. Parallel bounded docs/design: #149 corrections, #146 re-pin/reconcile, WO-10, WO-11. **#150 last.**

**Delta vs r299 §12:** (a) #152 moved **ahead** of the #143 rehearsal; (b) #145 implementation package inserted as an explicit stage before FDATG policy decisions; (c) #142/#148 reconciliation upgraded from "whoever merges second rebases" to a single-contract requirement; (d) staging/UAT gated on owner cost approval (unchanged in substance, now sequence-explicit).

**Unchanged invariants:** #152 ENV-1 gates all migration execution; #145 human gates gate identity-dependent cutovers; #151 gates farmer-data purposes; branch protection is an owner action; WO-0 remains first.

## 5. Bounded work-package deltas queue (design-only; none authorized for implementation)

| WP | Package | Scope of next delta | Gate |
|---|---|---|---|
| WP-A | WO-0 containment design | F-01/02/03 lockdown design + red-first acceptance tests (PostgreSQL + Data API) | owner-approved package (R301 §6) |
| WP-B | #152 reconciliation plan | row-by-row 87/80 mapping method, blob-proof protocol, live-catalog mapping, seed policy | no remote repair authorized |
| WP-C | WO-10 gate hardening | allowlist↔workflow sync test + main-HEAD reassertion design | prerequisite for any #150 motion |
| WP-D | WO-11 money fixes | N-148-1 coupon-reversal + N-148-2 FROM-state guard design | bounded design now; code later |
| WP-E | #145 identity spine package | r297 Phase 0–4 → acceptance-suite skeleton (unequal-UUID fixtures, provisioning truth table, RLS matrix) | human gates own data disposition |
| WP-F | #151 FDATG matrix | **delivered this round** (machine census + 48-row farmers matrix); Gemini bounded challenge next; counsel/human gates after | no ratification |
| WP-G | #149 adoption corrections | 5 corrections + bootstrap-line owner decision memo | owner approval |
| WP-H | Trace masking + consent representation | small design package (N-GEM-3 + consent authority reconciliation) | r300 candidate, now R301-consistent |

## 6. Register deltas (§10/§11/§15 of record)

- **§10 rows changed:** `#151 FDATG`: "v1.0 charter parked" → **"design/inventory active; Z field-level matrix delivered (r301, machine census @ a4a0d08); Gemini bounded challenge pending; no ratification"**. `main`: R301 re-verified same SHA. All other rows stand (no PR/CI/branch movement this round — repo watch machine-verified zero head changes).
- **§11 lens deltas:** lens 1 (FDATG) D → **D+ (inventory artifact now exists; enforcement hook still absent)**; lens 4 (legal register) — corrected citation base recorded (DPDP §12/§13, phased 13-May-2027), register itself still absent; lenses 2,3,5–10 unchanged.
- **§15 L0–L6:** unchanged — no tests or probes executed this round (docs/design only).

## 7. Provenance and boundaries

- **This round:** single-orchestrator machine derivation (SQL-tree parse, route/RPC/Storage scan, policy census — `scripts/r301_fdatg_matrix.py` + `r301_emit_matrix.py`, census JSON committed) + Z-curated semantics from prior verified rounds. No subagents (bounded inventory lane); no live probes; no test execution; baseline re-pinned, zero drift.
- **Writes:** docs-only commit to `work-orders/wo-bf-001-phase0-2026-11-05` (register update + FDATG matrix + census JSON) — same authorization pattern as r299 @ `63c0f71`. No code, migration, grant, RLS, data, secret, PR, merge or deployment action. PRs #142/#143/#148 untouched.
- **Register hygiene:** no new finding IDs created; Gemini findings deduped per §2; evidence classes preserved; falsifiers unchanged from the artifacts of record.
