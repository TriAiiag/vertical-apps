# WO-BF-001 — Phase 0/1 refresh (r299, 2026-11-08)

**Dispatch:** GPT Chair r298 (#103, comment 6723239304) + r298 addendum (#147, comment 6723228445): continue owner-authorised read-only Phase 0/1, refresh every ref, extend scope to PRs #148/#149/#150, deliver the nine WO §10 outputs plus the addendum outputs, bound to current SHA.
**Baseline (machine-verified 2026-11-08):** `main` = `a4a0d08ecd253e103c412325aa8a7fe1fc31e8f3`. Prior phase-0 baseline `902d900` is **tree-identical** to `a4a0d08` (the only main delta is the commit pair `a856f0c` add + `a4a0d08` revert of one WO-F14 test file; `git diff 902d900..a4a0d08` is empty). Therefore every prior Phase-0 finding bound to a PR head SHA remains SHA-valid without re-review.
**Mode:** read-only. One docs-only artifact commit on the existing Phase-0 branch (WO §8/§10 authorisation); no code, migration, grant, RLS, data, secret, merge or deployment action.
**Companion artifacts (unchanged, still authoritative):** the nine Phase-0 deliverables on branch `work-orders/wo-bf-001-phase0-2026-11-05` @ `61f731b` (first response, current-state, threat model, invariants, findings register, target-state/SLOs, roadmap, execution receipt, r1 correction log + evidence bundle).

---

## 1. Refreshed SHA inventory and changed-file counts (WO §10.1)

| Ref | Current SHA | Status vs WO §1 | Files | +/- | Notes |
|---|---|---|---|---|---|
| `main` | `a4a0d08ecd…8f3` | moved from `902d900`; **tree identical** | 0 net | 0 | branch **unprotected** (API: "Branch not protected", 404) — release-governance blocker confirmed |
| PR #142 (WO-E money-truth) | `73c0036bb7…1fc8` | head unchanged | 22 | +3307/−132 | mergeable clean; base `902d900` |
| PR #143 (migration-chain repair) | `2ef406789b…ed8` | head unchanged | 22 | +1111/−232 | mergeable clean; base `902d900` |
| PR #146 (custody bundle, draft) | `f4b409fd98…751` | head unchanged | 3 | +364/−0 | draft |
| PR #148 (WO-F14 checkout money-trust) | `78ecda34e…` | **new scope** | **93** | **+15664/−336** | base `a4a0d08`; ~90 commits; branch `fix/wo-f14-checkout-money-trust` |
| PR #149 (team working agreement, draft) | `3724e7756…` | **new scope** | 2 | +287/−1 | draft; branch `docs/team-working-agreement` |
| PR #150 (Vercel production auto-deploy) | `596196869…` | **new scope** | **47** | +1248/−0 | branch `ci/vercel-auto-deploy` |
| `fix/r181-farmer-route-mapping-and-payout-gates` | `fe245bda3e…f5d` | unchanged | 4 | — | no PR |
| `docs/r181-review-workflow-hardening` | `2897acef16…c14` | unchanged | 16 | — | no PR |
| `work-orders/backend-foundation-hardening-2026-11-05` | `e2fb91b32f…ab6` | unchanged | 1 | — | WO doc only |
| `work-orders/wo-bf-001-phase0-2026-11-05` | `61f731bdcf…3ef` | unchanged (this refresh appends) | 22 | — | Phase-0 artifacts |

- Changed-file entries across the six open PRs: 22+22+3+93+2+47 = **189** (+ r181 branches 4+16 = 209 entries; overlaps exist across PRs — see §3).
- Migration census at `a4a0d08`: root `supabase/migrations` = **87**, `apps/os-gateway/supabase/migrations` = **87** (nested tree exact duplicate; divergence analysis owned by #152 ENV-1 — not re-derived here per addendum §1).
- Branch inventory: 31 branches, all historically accounted; 3 fetched as new-to-local this round (`ci/vercel-auto-deploy`, `docs/team-working-agreement`, `fix/wo-f14-checkout-money-trust`) — all three are PR #150/#149/#148 heads, no unaccounted branch.
- CI on `a4a0d08`: Chair r298 recorded 9/9 main push workflows success; this round adds: scheduled **"Production Schema Drift Monitor & Auto-PR" FAILED** 2026-11-08T09:55:58Z (run 42469247672) at step *Setup Supabase CLI*; prior daily runs "success" are **false-green by construction** — `db-drift-monitor.yml:35-38` exits 0 when `SUPABASE_DB_URL` is unset ("Skipping live diff"). The monitor therefore emits **no reliable drift signal in either direction**; PR #142 carries the fail-loud fix, unmerged.
- Staging smoke (`ci.yml:90-109`): secrets-gated on `STAGING_URL` and `continue-on-error: true` — non-blocking; confirmed at source.

## 2. Files actually read this round (WO §10.2)

- Full diffs of PR #148 (93 files), #149 (2), #150 (47) at exact heads vs `a4a0d08`; PR file manifests for all six PRs via API (`inventory.json`, machine output).
- WO-BF-001 work-order doc at `e2fb91b`; prior Phase-0 first response + r1 correction log at `61f731b`.
- Workflow sources on main: `db-drift-monitor.yml`, `ci.yml` (secret-gating lines quoted in §1).
- Drift-monitor run history (6 runs) and failing run 42469247672 job/step detail via API.
- Branch-protection API probe; branch list; migration-tree census.
- All 67 WO §1 files were read in the prior Phase-0 round at SHAs that are **unchanged today** (see §1) — those reads remain valid; per-file re-reading was intentionally not duplicated.

## 3. Dependency / conflict graph, extended to #148/#149/#150 (WO §10.3 + addendum)

**Prior edges (unchanged, re-affirmed):**
- #142 ↔ #143: intersect only on `.agents/evals/jayeon_evals_behavioral.py` (non-overlapping hunks); #142's payout routes require #143's migration chain (encrypted columns) to be live.
- #142 ↔ r181-app: same file `farmer/payout-setup/route.ts`, overlapping hunks, opposite KYC-gate policies + contradicting tests — product decision WO-2 still unresolved.
- #146 / r181-wf: docs-only, no code coupling.

**New edges:**
- **#148 ↔ #142 (CONFLICT, same routes):** both rewrite `admin/orders/[id]/mark-cod-collected` and `undo-cod-collected`. #142 (WO-E, migrations `20261104000000-03`) vs #148 (WO-F14, migration `20261106000000`) replace the 3-step write with *different* atomic RPC contracts (`collect_cod_order`/`undo_cod_collected_order` exist only in #148). Whichever merges second rebases; RPC surface and reason→status mapping must be reconciled, not cherry-picked.
- **#148 ↔ #143:** #148's single migration (2064 lines, byte-identical in both trees, filename new vs main) depends on main-chain objects (`coupon_reservations`, `escrow_ledger`, `orders_payment_status_allowed` incl. `REFUND_INITIATED`) — consistent with order **#143 → #142 → #148**; no filename collision.
- **#148 ↔ #150 (allowlist drift becomes LIVE):** #148 adds workflow `w1-gate.yml`; #150's fail-closed CI gate hardcodes an 8-workflow mandatory allowlist (`scripts/deploy/ci-gate.sh:81-95`). If #148 merges and #150's allowlist is not updated, the new mandatory workflow is invisible to the production gate. Concrete cross-PR dependency.
- **#148 internals:** no `CREATE TABLE/POLICY/ENABLE ROW LEVEL` anywhere — RPC/trigger-only hardening, all SECURITY DEFINER with fixed empty `search_path`, REVOKE from PUBLIC/anon/authenticated, grants to service_role (guest/coupon-commit functions) — no RLS or identity-mapping changes; `farmers`/`profiles` unreferenced.
- **#149 ↔ r181-wf:** both edit root `AGENTS.md` (text-level). Substantive: #149 **deletes** the bootstrap line "Read this file, then the tail of Issue #103…" — removing the ledger from session bootstrap is a governance-behaviour change that needs explicit owner sign-off, and #149 currently lacks the canonical A–E evidence-label mapping, task-tiered bootstrap, variable AI bench, amendment rule and Agronomist authority clause (details §4/N-150-1).
- **#150 internals:** trigger `push: main` only; `environment: production`; same-SHA gate present (`head_sha=${SHA}` query + 8-workflow allowlist + fail-closed on failed/missing runs, 1500s deadline); budget 180+1500+1320+300 = 3300 s = `timeout-minutes: 55` (arithmetic verified); dry-run rehearsal path; **no staging prerequisite** (deploys straight to prod) and **no automated rollback**.

**Merge-order recommendation (unchanged where prior, extended):** #143 → #142 → #148 (with #142/#148 route reconciliation) → r181-app per WO-2 decision; #146 re-pin; #149 after corrections; #150 **last and only after** recovery gates + allowlist sync + owner approval (r298: production auto-deploy stays blocked).

## 4. Top findings — refreshed status + new (WO §10.4)

**Carried P0s — SHA-valid, still unowned by any open PR (falsifier and full evidence in `backend-foundation-findings-2026-11-05.md` @ `61f731b`):**
- **F-01 (P0)** `farmers.payout_kyc_status` client-writable (grants + permissive UPDATE policy + zero triggers). #148 adds zero policy/grant changes; #142 does not close it (prior round verified).
- **F-02 (P0)** systemic world-read class: 27 client-role permissive policies over 24 tables incl. farmers PII/plaintext bank/PAN.
- **F-03 (P0)** `profiles.role` self-elevation (column grant + unrestricted owner policy).

**Carried P1s (status unchanged):** F-04 (payout-setup dead-on-live + wrong identity space), F-05 (frontend never sends Authorization), F-06 (config-vs-use KYC gate decision), F-07 (activate-payout-upi cron gaps), F-09 (test-evidence gaps; settled favourable parts unchanged), F-10..F-13 (claim_pending_refund EXECUTE, storage cross-tenant, public-uploads latent).

**New findings this round (evidence: full diffs at pinned SHAs; three independent subagent reviews, §6):**
- **N-148-1 (P1, from #148's own disclosure, confirmed by read):** `mark_order_refunded` does not reverse a committed coupon use while cancel-after-pay does — asymmetric revenue leak on refunded Razorpay orders (`.agents/NEW_FINDINGS.md:298-310` vs migration L869-880). Falsifier: SQL test — capture with coupon → `mark_order_refunded` → assert `coupons.current_uses` unchanged.
- **N-148-2 (P1, pre-existing on main, disclosed):** admin `orders/[id]/status` accepts any target status without FROM-state guard → cancel-then-COMPLETED double-payout window (`.agents/NEW_FINDINGS.md:288-296`).
- **N-148-3 (P2):** `cancel_order_and_restore_stock` EXECUTE revoked from `authenticated` (#148 migration L1435-1437) — fail-closed but compat-breaking for any external JWT caller; enumerate callers before merge.
- **N-148-4 (P2):** in-RPC ownership check is dead code for the only granted caller (service_role → `v_owner` TRUE); route-level check is the real boundary (`cancel/route.ts:57-59`).
- **N-150-1 (P1):** #150 gate allowlist is a hardcoded trust anchor with no repo-sync test; drift is undetectable at gate time; **becomes live** if #148's `w1-gate.yml` merges first (§3).
- **N-150-2 (P1):** stale-SHA TOCTOU — no `github.sha == main HEAD` re-assertion before the deploy step; a mid-run merge deploys an older SHA (mitigated only by concurrency serialization).
- **N-150-3 (P2):** no staging prerequisite and no automated rollback in #150; production deploys straight from main.
- **N-149-1 (P2, governance):** #149 omits canonical A–E evidence-label mapping, task-tiered (L1/L2/L3) bootstrap, variable AI bench, amendment rule, and the human Agronomist authority seat; and deletes the #103-tail bootstrap line (see §3). Needs corrections before owner adoption.
- **N-146-1 (P1, custody): CUSTODY-1 STILL OPEN** — re-verified at `f4b409f`: handoff claims payout-candidate SHA-256 `79e5602cc44918e31da498621e03662ad080d21d5e9c9be5aa13be2f26d1834f`; committed bytes hash `1f0dd47b24e3b5e796e0ee2091852841791cc103d356cc0f6eed8c4d4cc3c5b7` (stable across `70780bb`→`f4b409f`; trivial normalizations excluded). Context candidate = normalized-derived vs main route; payout candidate = materially rewritten derivation (plaintext bank-number write path, no self-stamp). Review inputs, not active code.
- **N-INFRA-1 (P1, evidence upgrade):** drift monitor provides no reliable signal in either direction — false-green without secret (`db-drift-monitor.yml:35-38`) **and** flaky setup step (2026-11-08 failure at *Setup Supabase CLI*, run 42469247672). Both machine-cited this round.

## 5. Prior findings: confirmed / falsified / unverified (WO §10.5, refreshed)

- **Confirmed and still open:** F-01..F-13 (per §4), PAY-N13/N18/N19/N20/N21, MIG-N1(→F-08)/N2/N4/N9/N11, OPS-N2/N3/N4/N9, CUSTODY-1 (re-verified today).
- **Falsified (stand):** KYC-revocation race on money path; empty-evidence review route; suspended-payout bypass; webhook UNIQUE loss; #142 self-stamp VERIFIED; r181 test envelope rumours; admin/cron guard rumours; "CI outage" (recovered; current runs green — Chair r298 + this round's API data).
- **Unverified (evidence named, unchanged):** HTTP-layer PoCs for F-01/02/03 (needs staging-clone PATCH+GET); deployed Vercel commit; per-test CI outcomes; prior-round agent execution; 18/28 pending migrations outside prior cache; #148's three self-disclosed findings NF-8/9/10 reproduced only per their own write-ups (NF-8/NF-9 now read-confirmed by this round's diff review; live execution still pending); Razorpay SDK response shapes in production; GitHub `production` environment's server-side protection settings for #150 (API probe of environments not in this lane's scope).

## 6. Real agents vs simulated (WO §10.6, this round)

- **3 real independent subagent runs** (fresh-context, runtime-assigned IDs, same model family — labelled same-model, weaker than distinct-model per r289 §B): #148 deep-diff `agent-84845dd6-865c-4fa8-9cf6-f5aaabefbcb0`; #150 deep-diff `agent-08815a35-43ba-428d-bfe1-9af42235f189`; #149+#146 custody `agent-47cd700d-5e08-4026-a272-4de65d4a151d`. One transient tool failure on the first #149/#146 attempt; retried cleanly.
- Orchestrator (Z chair) verified refs, computed inventory/diffs/census/probes (§7), and cross-checked subagent claims against pinned SHAs; every load-bearing new finding above quotes file:line from the diffs. Prior Phase-0's 9 real subagent runs remain documented in `backend-review-execution-receipt.md` @ `61f731b`.
- No distinct-model shadow was available this round; no agent/session metadata beyond the IDs above is claimed.

## 7. Test/verification commands actually executed (WO §10.7)

- GitHub API (read-only): PRs ×6 + file manifests; branch protection; CI run list for `a4a0d08`; drift-monitor workflow runs ×6 + failing-run job/step detail. (Machine output: `inventory.json` in this commit.)
- Git (read-only): `fetch origin --prune`; `rev-parse` ×11 refs; `diff --stat` / `--name-status` `902d900..a4a0d08` (empty — tree identity); PR-head containment checks; migration-tree censuses (87/87).
- SHA-256 recomputation of all three #146 custody artifacts at `f4b409f`; handoff-claim comparison; candidate-vs-main route diffs (verbatim/derived classification).
- Three subagent static deep-diff reviews (93+47+2 files + custody recheck).
- **Not executed:** repo test suites (no build in this lane), live-DB probes (no authorized read channel used this round; live facts quoted from Chair r288/r292/r298 and r244 #6647872963 only), #150 fixture-suite execution, HTTP-layer PoCs.

## 8. Proposed bounded work-order sequence (WO §10.8, updated)

Prior WO-0..WO-9 (roadmap @ `61f731b`) stands, with these amendments:
1. **WO-0 trust-truth lockdown** — unchanged, still first (F-01/02/03 unowned).
2. **WO-1 merge #143** — unchanged; note #148's migration applies cleanly after it (dependency §3).
3. **WO-2 KYC-gate product decision** — unchanged (F-06; blocks #142↔r181-app).
4. **WO-3 merge #142** — now explicitly **must reconcile the admin COD routes with #148's `collect_cod_order`/`undo_cod_collected_order` contracts** (§3 conflict edge).
5. **WO-3b merge #148** (new) — after #142 reconciliation; before merge: decide N-148-3 caller enumeration; add negative-grant tests for the new RPCs; queue N-148-1/N-148-2 as follow-up fixes (they may land with or after).
6. **WO-4 r181-app** — unchanged.
7. **WO-5..WO-9** — unchanged (cron hardening, frontend Authorization, custody re-pin, r181-wf corrections, supply chain).
8. **WO-10 (new, small): #150 allowlist-sync CI assertion** — pin `ci-gate.sh` allowlist ↔ repo workflow names as a test; add HEAD-SHA re-assertion before deploy; prerequisite for any #150 consideration.
9. **WO-11 (new, small): money state-machine fixes** — N-148-2 FROM-state guard on admin status route; N-148-1 coupon reversal on refund.
10. **#149 adoption package (new, docs):** add canonical A–E mapping, task-tiered bootstrap, variable bench, amendment rule, Agronomist authority; owner decision on the #103-tail bootstrap line deletion.
- Cross-cutting: #152 ENV-1 gates all migration execution; #145 human-gated identity reconciliation gates any identity-dependent policy cutover; #151 FDATG governs farmer-data purposes; branch protection is an **owner action** (main currently unprotected).

## 9. Actions NOT taken (WO §10.9)

No merges, no PRs opened/closed, no reviews submitted, no deployment, no production Supabase access (no DDL/DML/probes), no secrets created/rotated/read, no cloud projects, no branch deletions, no force-pushes, no changes to PRs #142/#143/#148 contents, no writes to main. The **only** write action of this round: appending this refresh document + `inventory.json` to the existing Phase-0 artifacts branch `work-orders/wo-bf-001-phase0-2026-11-05` (docs-only, per WO §8/§10 and #147 body authorisation).

---

## 10. Master current-state register (addendum output 1)

| Front | State @ 2026-11-08 | Evidence label |
|---|---|---|
| main `a4a0d08` | tree = 902d900; unprotected; 9/9 push workflows success; drift monitor false-green + 2026-11-08 setup flake; staging smoke secrets-gated non-blocking | A |
| #142 WO-E money-truth | open, clean, head unchanged; F-01..F-07 interplay documented; fail-loud drift fix rides here | A (diff) / E (runtime) |
| #143 migration repair | open, clean, head unchanged; mirrored-tree byte checks 10/10+4/4 (prior round) | A (diff) / E (chain execution) |
| #146 custody | draft; CUSTODY-1 STILL OPEN (re-verified) | A |
| #148 WO-F14 | open, 93 files, no RLS/table-policy changes, heavily tested, fail-closed; conflicts #142 on admin COD routes; NF-8/9 disclosed | A (diff) / E (live Supabase behaviour; CI uses pg_net/pg_cron stubs) |
| #149 working agreement | draft; 4 required corrections + 1 governance deletion flagged | A |
| #150 auto-deploy | open; gate fail-closed, budget verified; allowlist drift + stale-SHA P1s; no staging prereq; must stay unmerged per r298 | A (diff) / UNVERIFIED (environment settings) |
| r181 branches ×2 | heads unchanged; findings stand | A |
| #144 P0 ACL debate | WO-1 v3.1 accepted as design-stage final annex (Chair r298 #6723211802); SQL/TS NOT implementation-approved | D (design accepted, E executed) |
| #145 identity/provenance | 36/36 farmers unlinked; 30 synthetic-name rows provenance-compromised + 6 unknown; Z r297 root-cause + identity-spine delivered; human gate owns reconciliation | A (aggregates) / NEEDS-HUMAN |
| #147 this WO | Phase 0/1 read-only; this refresh binds to a4a0d08 | A |
| #151 FDATG | v1.0 charter parked; policy design only; no ratification | D |
| #152 ENV-1 | 87/87 nested duplicate; 28 local-only + 21 remote-only divergence; governs future environments; no repair authorized | A (census) / E (reconciliation) |
| #109 feature board | stale (last 2026-10-16, Chair r298); must not be treated as runtime truth | D |

## 11. Completeness / gap matrix — ten addendum lenses (addendum output 2)

Labels per root AGENTS.md: A machine-verified · B implemented-dormant · C known-red-assigned · D doc-debt · E never-tested. Falsifier in parentheses.

1. **Farmer data authority / FDATG** — D/E: #151 charter exists, unratified, no enforcement hook in CI or schema (falsifier: no field-level purpose mapping anywhere in migrations).
2. **Farmer-rights / field operations** — E: shared devices, phone change, offline correction, grievance: no code, test or design artifact (falsifier: `grep -ri grievance apps/` → design docs only).
3. **Agronomy / human claim authority** — D: `ESCALATE_TO_AGRONOMIST` exists in workflow docs; no enforcement; #149 omits the seat (falsifier: no gate blocks AI-authored advisory content).
4. **India legal/regulatory register** — E: no register; #144 public-field whitelist explicitly NEEDS-HUMAN (falsifier: no counsel-question list in repo).
5. **Third-party / processor governance** — E/D: Razorpay/OTP/SMS/storage vendors in code, no vendor register, data-location/contract/offboarding inventory absent (falsifier: no `docs/vendors/`).
6. **Business ops / support / disputes** — E: NF-8 shows the admin status state machine is unguarded; no disputes/refunds/payout-reconciliation runbook (falsifier: no ops runbook docs).
7. **Continuity / DR** — E: no backup/restore drill, RPO/RTO undefined, drift monitor unreliable (N-INFRA-1) (falsifier: no restore-test artifact).
8. **Reliability / performance** — E: no SLO/SLI anywhere; connection-pool/rate-limit values ad-hoc (falsifier: grep `SLO` → docs only).
9. **Usability / accessibility (Telugu-first, low-literacy, shared/old Android)** — E: zero end-user validation (owner-confirmed); synthetic personas are not validation (falsifier: no moderated session record).
10. **AI governance** — D: AGENTS.md/PROTOCOL rules exist (provenance, no training on farmer data); enforcement is procedural, not technical; #149 gaps (falsifier: no automated check on dataset eligibility).

## 12. Dependency graph, critical path, parallel-safe work (addendum output 3)

**Critical path:** WO-0 lockdown → #143 → #142+#148 reconciliation → r181-app (WO-2 decision) → #152 staging environment (owner-approved cost) → staging/UAT per r298 gates → pilot decision.
**Parallel-safe (read-only/docs):** #146 re-pin, #149 corrections, WO-10 gate-hardening design, FDATG field-matrix drafting, legal-question compilation, NF-8/9 fix design.
**Mutually exclusive writes:** #142 ↔ #148 (admin COD routes); #149 ↔ r181-wf (AGENTS.md); any migration apply ↔ #152 gate; any #150 merge ↔ allowlist sync + recovery gates.
**Chess-move note:** merging #142 before WO-0 ships decorative KYC gates; #142 before #143 bricks payout-setup on live; #148 before #142 is currently blocked by the shared-route conflict, not by the migration chain.

## 13. Decision register (addendum output 4)

| # | Decision | Alternatives | Status |
|---|---|---|---|
| D1 | Merge order #143 → #142 → #148 → r181-app | #148-first (blocked by route conflict); independent merges (rejected: shared-route conflict) | proposed, Chair adjudication |
| D2 | KYC config-vs-use gate (F-06) | conditional-C carried from prior round: keep config gate until cron fixed, then Option A; block "Option A + unfixed cron" | carried, WO-2 |
| D3 | #150 disposition | hold until WO-10 + recovery gates + owner approval (r298 hard stop) | held |
| D4 | #149 adoption | correct 5 items (A–E mapping, tiered bootstrap, variable bench, amendment rule, Agronomist seat) + owner decision on #103-tail deletion | NEEDS-HUMAN |
| D5 | CUSTODY-1 | re-supply or re-hash payout artifact; correct handoff table before any verdict consumes it | open, assigned #146 |
| D6 | NF-8/NF-9 money fixes | WO-11 small package | proposed |
| D7 | Branch protection on main | owner establishes protections/required checks (r298 blocker) | NEEDS-HUMAN (owner) |
| D8 | #145 reconciliation scope | phone-only auto-bind prohibited; human-gated per Z r297 / Chair adjudication | NEEDS-HUMAN (owner) |

## 14. Recovery sequence — preserve / repair / re-architect / replace / retire (addendum output 5)

- **Preserve:** #148's fail-closed money RPC design + its red/green SQL suite (best test asset in repo); the Phase-0 evidence bundle; #143's migration repairs.
- **Repair:** F-01/02/03 grant/policy lockdown (WO-0); NF-8/9 (WO-11); custody hash (D5); #149 corrections (D4); drift monitor fail-loud (via #142).
- **Re-architect:** identity spine (Z r297 on #145: bind→prove→tighten, single-writer `bind_or_create_farmer()`); migration-tree single source (#152); application-layer ID-space purge (P2 of r297 spine).
- **Replace:** false-green evals/oracles with schema-conformance CI gate + behavioural unequal-UUID ownership tests (r297 proposal); drift monitor with fail-loud + secret-present variant.
- **Retire:** `USING(true)` permissive policies; duplicate nested migration tree (after #152 resolution — retire only the duplicate, never root); #150 auto-deploy activation until every recovery gate passes; the wrong-key eval patterns (`.eq('id', session.userId)`).

## 15. L0–L6 validation truth (addendum output 6)

| Level | Scope | Status |
|---|---|---|
| L0 static/type/lint | CI push runs on `a4a0d08` | **A** (9/9 success, Chair r298 + API) |
| L1 unit/behavioral evals | eval suites; skip-tolerance partially settled; #148 SQL suite green vs its own fixtures (stubs) | **B/C** (mixed; stubs not real Supabase) |
| L2 integration/RLS negative tests (real identities) | none on live-equivalent env | **E** |
| L3 migration clean-install/upgrade/replay rehearsal | blocked by #152 divergence | **E** |
| L4 E2E user journeys | hermetic Playwright exists; no real-backend journey evidence | **E** |
| L5 staging/UAT | no staging project; #152 governs creation (owner cost approval) | **E** |
| L6 end-user validation | owner-confirmed zero end users | **E** — no end-user validation claimed |

---

**Stop line:** this refresh ends read-only Phase 0/1. No implementation is authorized; transitions require owner-approved work packages per r298 §6. All live-DB claims in this document are quoted from Chair-verified comments, not probed this round.
