# r181 — Review-workflow conformance audit & hardening amendments

**Date:** 2026-11-05 · **Seat:** Chair Z / Z.ai
**Dispatch:** owner instruction (chat, 2026-11-05): continue the r180 follow-through; while doing so, audit our own workflow for drawbacks/loopholes and update it; verify the tools/methods actually run per plan.
**Scope of this document:** (1) conformance of r180/r181 against `AGENTS.md` §6–§8 and `docs/ai-debate/PROTOCOL.md`; (2) loopholes found in the workflow itself; (3) the amendments applied in this branch; (4) the execution log that proves the multi-agent protocol actually ran.

---

## 1. Conformance audit — r180 (adjudication) and r181 (follow-through)

| Protocol requirement (AGENTS.md §7 / PROTOCOL.md) | r180 / r181 execution | Conformance |
|---|---|---|
| **SAT panel**: seats matched to what is being viewed; every expert seat with a 1:1 adversarial shadow | r180: 7 analytic seats from the PR #146 handoff; **2 seats backed by actually-executed shadow agents** (context domain `agent-abfd85a6`, payout domain `agent-2e8a14d6`); remaining seats chair-verified with tool-backed probes (live catalog, migration ledger, real-SDK probes, GitHub cross-checks). r181: patch shadow `agent-646ea842` executed pre-push. | **PARTIAL, disclosed** — the receipt names which seats had executed shadows vs chair-only verification. Amendment A2 below makes this disclosure mandatory. |
| **Mode menu, state which**: chess move-order; CoT; ToT; GoT; self-consistency; step-back; ReAct; PAL/PoT; debate/consensus | r180 used: step-back (invariants before code debate), PAL/PoT (probe exit codes as proof), self-consistency (hash re-derivation via two endpoints), ReAct (observe→probe→re-observe on the 404→403→42703 chain). r181 used: **chess move-order** (commit → shadow attacks → adjudicate → fix → push; never push before the shadow's move), **ToT** (envelope-write branch analysis: live-tuned / main-tuned / hybrid / adaptive — main-tuned chosen with reasons), **debate/consensus** (shadow-B FIX-FIRST verdict vs chair assessment; SB-1 adopted, NB-3 partially adopted with corrected claim strength, NB-6 rejected as out-of-scope). | **PARTIAL** — r181 ran two major objectives (patch + governance) in one round, straining move-order's "one major objective per round"; re-graded on shadow-A's audit-honesty pass |
| **No AI approves its own work** (PROTOCOL §1) | The patch author (chair) did not self-approve: shadow-B reviewed the diff; red-leg proof ran against pre-patch code; merge remains a human action (PR creation is left to the owner). | **MET** |
| **Oracles before claims** (§3.4) | Every load-bearing claim in the r180 report carries a probe ID (E1–E7); the r181 patch carries jest exit codes. | **MET** |
| **Receipts append-only, reproducible, in #103** | r180 report delivered as a file; **#103 receipt could not be posted — the sandbox PAT lost Issues:write** (see L5). Paste-ready receipt committed under `pending-posts-r181/`. | **BLOCKED by credential scope — workaround documented, amendment A5 added** |
| **Red lines** (never weaken a test for green) | The L7R compliance probe failed against the shadow-B refactor; the fix restored direct `BankAccountCrypto.mask` calls in the route — **the eval file was not touched**. | **MET** (this near-miss is the canonical example for amendment A3) |
| **Failure taxonomy §8** | Patch-test failures during development (missing react, husky prepare, mock fidelity) were root-caused, not retried-blind. | **UNVERIFIED** — chair self-narration only, no archived artifacts for those dev failures (re-graded per shadow-A; A11 adds the failure ledger) |

**Verdict:** the protocol works as designed where it was followed; the gaps are in *evidence handling*, *agent-execution proof*, *vacuous greens*, and *credential-scope pre-verification* — none of which the current text mandates. Hence the amendments below.

---

## 2. Loopholes found in the workflow itself

| ID | Loophole | Evidence (this round) | Fix |
|---|---|---|---|
| **L1** | **Evidence-preservation has no re-derivation gate.** The PR #146 handoff recorded a SHA-256 for the payout candidate that does not match the preserved bytes (`79e5602c…` recorded vs `1f0dd47b…` actual; git blob `9230053a`, size 7669; no line-ending variant matches). "Preserved as received" was unverifiable for one of two files. | r180 CUSTODY-1 | **A1** — preservation checklist |
| **L2** | **"Agents ran" claims had no enforced log format.** PROTOCOL §P6 forbids claiming agents that didn't run, but nothing specifies *how* to prove they did. | r180/r181 agent IDs existed only in chair notes | **A2** — mandatory execution-log table |
| **L3** | **String-presence evals certify nothing.** (a) `jayeon_evals.py:1322` KYC probe passes vacuously on a route that 404s for everyone (`kyc_status` ⊂ `payout_kyc_status`; `"verified"` ⊂ the 403 error string). (b) The same class of probe (L7R) *failed* a functionally-correct refactor in r181 — string gates false-negative indirection and false-positive dead routes. | PAY-N7; r181 L7R near-miss | **A3** — pairing rule |
| **L4** | **No liveness oracle for authenticated routes.** Both farmer routes were fully broken (404/403 for every caller) for weeks with all static gates green; additionally the only frontend consumer sends no Authorization header (CTX-N1), so even a fixed route serves no one. | r180 Blockers A/B; CTX-N1 | **A4** — route-test + caller-reachability rule |
| **L5** | **Credential write-scopes discovered mid-delivery.** The PAT lost Issues:write and Pull-requests:write between rounds (rotation noted 2026-11-03); the first comment POST 403'd mid-round, forcing a delivery-channel re-plan. | r181 delivery re-plan | **A5** — round-start scope probe |
| **L6** | **Applied migrations are not textually frozen.** `init_schema.sql:219` says `order_items.product_id … ON DELETE SET NULL`; the live FK is `RESTRICT`; no migration alters it — the init file was edited in place after being applied. The forward-only rule covers *new* migrations, not edits to *applied* ones. | r180 DRIFT-1 | **A6** — applied-migration immutability |

---

## 3. Amendments applied in this branch

**A1 — Evidence-preservation gate** (AGENTS.md §7 addition). When preserving third-party artifacts for review (`.ts.txt` candidates, screenshots, dumps): after committing, **re-derive SHA-256 from the stored blob via two independent endpoints** (raw + contents API), and record blob git-SHA + byte size next to the hash. A recorded hash that was computed *before* upload is a claim, not evidence.

**A2 — Sub-agent execution log** (AGENTS.md §7 addition). Any receipt asserting multi-agent work includes a table: seat/shadow name, task ID, agent ID, model, prompt digest, token count, and the disposition of each load-bearing claim (CONFIRMED / WEAKENED / FALSIFIED / adopted / rejected-with-reason). Shadows' claims are not evidence until the chair has re-verified or falsified them — r180 falsified 2 of 12 shadow claims (the FK hypothesis; the strict-TS hypothesis), which is the shadow system working, and the adjudication table is what makes it visible.

**A3 — Vacuous-green pairing rule** (AGENTS.md §8 addition). A string-presence eval that is green while its target has **no green behavior test** is a vacuous pass — file it as a finding, never as a gate satisfaction. The paired behavior test must itself have a **demonstrated red-leg** (it fails on the known-broken predecessor) — a behavior test that cannot fail satisfies nothing. When a structural probe forces code shape (the L7R lesson: a correct refactor that hid `BankAccountCrypto.mask` behind a helper parameter failed the probe), keep the probe meaningful AND file the eval for behavior-level upgrade in the same round (PAY-N7 pattern).

**A4 — Route liveness rule** (AGENTS.md §7 addition). Every money-path or farmer-facing API route ships with (a) a behavior test on the real SDK contract envelope (the `any`-typed client makes `tsc` structurally blind — only executed mocks catch destructuring regressions), and (b) an intake check that a *reachable* caller exists (grep callers + auth plumbing). A perfectly fixed route with no authenticated caller is a finding, not a delivery.

**A5 — Round-start scope probe** (AGENTS.md §6 addition). Before any write-dependent delivery, cheaply verify the token's actual scopes with **side-effect-free discriminators**: `POST /git/refs` create+delete of a throwaway branch (201/204 = Contents:write, and the branch is deleted so nothing persists); a comment POST with an **invalid empty body** (422 = Issues:write present, 403 = absent — nothing is created either way); `POST /pulls` with a nonexistent head (403 vs 422 discriminates PR-write). Never probe by posting real content into append-only channels (#103 discipline). Delivery plans pick channels the token can actually write; paste-ready artifacts are prepared *up front* when comment scopes are absent — not after a mid-round 403. The 403 response bodies from this round's failed probe are archived below (A11).

**A6 — Applied-migration immutability** (.agents/AGENTS.md DB protocol addition). Once a migration is applied anywhere, its file is frozen history. Discovering drift between an applied file and live catalog (column lists, FK actions, constraints) is a **DRIFT-class finding**: reconcile with a new forward migration or a documented reconciliation in the chain-repair PR (the #143 pattern) — never by editing the applied file, and never by assuming the file is truth.

**A7 — Token-stowage check** (AGENTS.md §6.3 addition, shadow-A SA-2). At round start, verify the credential's stowage: expected path, mode 600, and **not tracked in any git repo** (`git ls-files` on the sandbox project repo too, not just the product repo). This round's own sandbox had the PAT at mode 755 and git-tracked in the sandbox project repo — found by the shadow, fixed operationally (untracked, chmod 600, gitignored) before this branch was pushed.

**A8 — Shadow prompt/output archiving** (shadow-A SA-1/A8). A digest in a table is not evidence without the artifact it digests. Shadow prompts are archived verbatim under `pending-posts-r181/shadow-prompts/` with SHA-256 sums and token counts; sandbox death must not be able to destroy the only originals. Agent outputs are quoted claim-by-claim in the adjudication docs (full transcripts remain session-bound — a disclosed limitation).

**A9 — Environment pinning for local evidence** (shadow-A). While CI is down (check-runs = 0 since 10/13), local test evidence must pin its environment: node version, npm workspace root (deps hoist to the repo root in this project — a partial `apps/os-gateway`-only install silently lacks `react`), install command, and lockfile state. r181 evidence: node v24.22.2, npm 11.19.1, `npm install --ignore-scripts` at the worktree root, repo `package-lock.json` at 902d900.

**A10 — Chicken-and-egg rule for execution logs** (shadow-A SA-1). The branch that introduces the execution-log standard must itself carry a complete log at push time — including the shadow that reviewed that very branch. This branch therefore records R181-SHADOW-WORKFLOW (`agent-d3b9c93f…`, dispatched pre-push, verdict FIX-FIRST, all blocking items adopted) in §4 below.

**A11 — Failure ledger** (shadow-A). Probe and delivery FAILURES are evidence, not noise: archive the failing response bodies (status + body) in the round's receipt — e.g. this round's `403 Resource not accessible by personal access token` on the comment POST, the `husky install` prepare failure, the partial-install `Cannot find module 'react'` failure. Narrative-only failure handling is unverifiable (the re-grade of §1's taxonomy row).

---

## 4. Execution log — proof the protocol ran (A2 applied to this very round)

| Agent | Task ID | Agent ID | Model | Prompt SHA-256 (archived) | Tokens | Disposition |
|---|---|---|---|---|---|---|
| Shadow — farmer-context seat | R180-SHADOW-CONTEXT | `agent-abfd85a6-1ec5-4044-93a5-a66340c92707` | glm-5.3 | `033b6bc0…` | 53,660 | 8 findings (CTX-N1…N8); 2 hypotheses chair-falsified (FK SET NULL; strict-TS mask(null)); 1 non-finding self-corrected (caller syntax) |
| Shadow — payout seat | R180-SHADOW-PAYOUT | `agent-2e8a14d6-8916-4152-a2ce-ca5dbd7f6c9b` | glm-5.3 | `cb928a38…` | 42,187 | 9 findings (PAY-N1…N9); claim I (TS compile error) FALSIFIED by chair; PAY-N2/N3 verified against live cron route |
| Shadow — patch review | R181-SHADOW-PATCH | `agent-646ea842-e18a-467a-9c66-4025f4bc5ad3` | glm-5.3 | `68bfeeac…` | 85,207 | Verdict FIX-FIRST: SB-1 adopted (mask-echo guard), NB-1 adopted (IFSC alert), NB-2 adopted (error taxonomy), NB-7 adopted (relative fixtures), 6 coverage gaps closed; NB-6 rejected (out of scope); P4 claim-strength corrected per NB-3 |
| Shadow — workflow/governance review | R181-SHADOW-WORKFLOW | `agent-d3b9c93f-7c6d-4925-a6cc-a62948e57630` | glm-5.3 | `2c4ff821…` | 60,896 | Verdict FIX-FIRST: SA-1 adopted (this very table's columns + this row — A10), SA-2 adopted (sandbox PAT was 755 + git-tracked → untracked/chmod'd/gitignored operationally; A7), SA-3/SA-4 adopted (r180 addendum), SA-5 adopted (side-effect-free A5 probe), SA-6 adopted (A3 red-leg + eval-upgrade filing), SA-7/SA-8 adopted (PR-body sentence, README caveat), A9–A11 added; §1 re-grades accepted (mode-menu → PARTIAL, failure-taxonomy → UNVERIFIED) |

Full prompts verbatim: `pending-posts-r181/shadow-prompts/` (+ `SHA256SUMS`). Agent outputs are quoted claim-by-claim in this document and the r180 report; full transcripts are session-bound (disclosed limitation, A8).

**Tool-backed verification (PAL/PoT — exit codes / machine output):**

| Check | Command class | Result |
|---|---|---|
| r181 behavior tests (patched routes) | `npx jest … r181` | **20/20 passed**, exit 0 |
| Red-leg proof (pre-patch routes) | same suite vs `git checkout HEAD -- <routes>` | **13/16 failed** (the 3 passes are paths the original code already handled: 404/400 classes) — the suite can fail, therefore it protects |
| Phase-6 compliance (L-7 write path) | `pytest test_phase6_compliance.py` | **12/12 passed** (after restoring direct mask calls; eval untouched) |
| Regression sweep | `npx jest … "m5\|payout\|rls-audit\|architecture-gates"` | **136/136 passed** |
| Live schema probes (r180) | `chair_probe_v1` SELECT-only ×12 | farmers 36 cols; orders CHECK domains; FK actions; migration ledger 80 applied / 28 pending |
| Real-SDK contract probes (r180) | `@supabase/supabase-js@2.107.0` ×10 read-only cases | envelope keys verified; live 42703 / PGRST116 reproduced |
| Push self-consistency | remote ref vs local HEAD | both `fe245bda3ee4816bbf2c54591b5b445b06a7ef5d` |
| Write-scope probes (r181) | ref create/delete; comment POST; PR POST | Contents:write ✅; Issues:write ❌; Pull-requests:write ❌ → delivery channels re-planned before any further writes |

**Known limitations (disclosed, not hidden):** the 7 seats of the r180 board were not 7 separate process-isolated agents — 2 domains had executed shadows, the rest were chair-run with tool-backed probes; production remains 46 commits behind main, so no route fix is live until the pending chain merges; CI check-runs have been down since 10/13, so all test evidence above is local-exit-code evidence, not CI evidence (environment pinned per A9: node v24.22.2, npm 11.19.1, `npm install --ignore-scripts` at worktree root, repo `package-lock.json` at 902d900); agent transcripts are session-bound — prompts and dispositions are archived, full outputs are not.

### 4b. Failure ledger (A11) — the round's failures, preserved

| Failure | Status/body | Disposition |
|---|---|---|
| Comment POST → PR #146 | HTTP 403, `{"message":"Resource not accessible by personal access token","documentation_url":"…/issues/comments#create-an-issue-comment"}` | Scope probe revealed Issues:write absent; delivery re-planned to paste-ready channel (A5 written from this) |
| PR-create POST (probe, nonexistent head) | HTTP 403, same class | Pull-requests:write absent; owner opens PRs from pushed branches |
| `npm install` (worktree app dir) | `npm error path … command failed … husky install` | prepare-script blocked install; re-ran with `--ignore-scripts` |
| First jest run | `Cannot find module 'react' from '…/next/dist/server/app-render/dynamic-rendering.js'` | Workspace hoisting — root-level install required (A9) |
| Phase-6 mid-round | `test_L7R_payout_setup_masks_via_crypto` FAILED (1/12) | Refactor hid `BankAccountCrypto.mask` behind a helper; restored direct calls, eval untouched (A3 case study) |

---

## 5. What this branch does NOT do

No application code, no migrations, no live-data changes, no credential rotation, no PR merges. The two r181 branches are proposals for human review: `fix/r181-farmer-route-mapping-and-payout-gates` (application patch + tests) and `docs/r181-review-workflow-hardening` (this documentation). Merge decisions belong to the owner, per PROTOCOL §3.
