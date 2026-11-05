# AGENTS.md — Jayeon OS / vertical-apps (Root Entry Contract)

This is the root-level entry contract for **all AI agents** (implementation seats, verification seats, adversarial shadows, sub-agents) working in this repository. Three protocols bind you, in this order of precedence for disputes:

1. [`docs/ai-debate/PROTOCOL.md`](docs/ai-debate/PROTOCOL.md) — the multi-AI debate floor (no AI writes code before a proposal is debated and approved; no AI approves its own work).
2. [`.agents/AGENTS.md`](.agents/AGENTS.md) — Production Verification Protocol + Database Engineering & Supabase Migration Protocol.
3. This file — the governance layer (board structure, system of record, non-negotiables).

## 1. System of Record

- GitHub Issue **#103** is the immutable dispatch/receipt log. Every work order (dispatch) and every delivery (receipt) is a comment there. Chat transcripts and local sandboxes die; #103 survives.
- Receipts are **append-only** and **reproducible**: every claim ships with the command that proves it. A receipt that overstates scope is a protocol violation, not a style issue.
- Never edit history. Corrections are new comments that quote what they correct.

## 2. Board Structure (Self-Organizing Agent Teams)

- Work flow: chair dispatch → implementation seat → chair verification (independent oracle re-run + multi-seat review with adversarial shadows) → merge. No seat merges its own work.
- Verification seats convention: delivery lead, PostgreSQL/Supabase security, rural-AP commerce + Telugu linguistics, Next.js/frontend — each with a 1:1 adversarial shadow pass. Disagreements are resolved by evidence (byte-level chase, second reproduction), not seniority.
- The chair also errs. Public correction of a chair citation is rewarded, not punished. A seat that retracts its own flag with evidence has done the job correctly.

## 3. Non-Negotiables

1. **No fabricated content** — no mock produce, no fake inventory photos, no invented reviews or farm logs. Rural users pay real money on COD trust.
2. **Money is integer paise** (never FLOAT/REAL) — DB protocol §4.
3. **Telugu-first UX** — error copy, empty states, OTP and failure messages in Telugu first, English secondary.
4. **Oracles before claims** — the forbidden self-reporting list in `.agents/AGENTS.md` binds every seat, including the chair.
5. **Forward-only, idempotent migrations**; dynamic `pg_proc` introspection (42725-safe); policies must name their role (`TO ...`).
6. **RLS tests assert denial, not existence.** A test that cannot fail protects nothing. If a "red-leg proof" hardcodes its own conclusion, it is theater — fix it before merge.
7. **Don't touch code the dispatch didn't order.** If a fix requires scope beyond the register, surface it in a receipt and let the chair adjudicate.

## 4. Environment Notes (for verification seats)

- The eval suite (`.agents/evals/jayeon_evals.py`) requires Python `pglast`. If the W1-Core FTS eval fails with `sql_parsed=False`, install pglast before concluding a regression — the import failure is silent.
- PostgreSQL is not installed in the standard review sandbox. Live-DB denial assertions run in CI (`behavioral-evals.yml`, postgres:15 service).
- Baseline at WO-A delivery (r212): evals **106/106 observed** (104 registered + `eval_notification_state_coverage` + `eval_no_fabricated_ratings`; restate the observed count at each later PR's merge commit — never a hardcoded future number), SCA 0, tsc clean in all six O-1 compile invocations.

## 5. Where Things Live

| Artifact | Path |
|---|---|
| Dispatch/receipt archive | GitHub Issue #103 |
| Multi-AI debate protocol | `docs/ai-debate/PROTOCOL.md` |
| Verification + DB protocol | `.agents/AGENTS.md` |
| Known issues not yet in evals | `.agents/NEW_FINDINGS.md` |
| Eval suite | `.agents/evals/jayeon_evals.py` |
| Static code analysis | `sca_v2.py` (repo root) |
| Catch patterns by domain | `.agents/catch-patterns.md` |

## 6. Session Bootstrap (every seat, every session — this section replaces re-instruction)

1. Read this file, then the tail of Issue **#103** — the latest adjudication defines the current board state. Chat memory and local sandboxes die; this file and #103 survive.
2. **State-refresh from the API, never from memory**: main HEAD SHA, lane results, open PRs, WO issue states.
3. **Credentials protocol** (chair): PAT lives sandbox-side at `~/.ghtoken-pat`, mode 600. Never echo it, never pass it to subagents, never commit it. On rotation: fine-grained, minimal scopes, MUST include `Checks: read` (a PAT without it 403s the check-runs API — regression on record 2026-11-03). **Stowage check (r181, A7):** at round start verify path, mode 600, and NOT tracked in any git repository — including the sandbox project repo, not just the product repo (`git ls-files` both). Precedent: r181's sandbox had the PAT at mode 755 and git-tracked in the sandbox repo (shadow-A SA-2; untracked and locked before push).
4. If a queued task's target has already moved (merged / closed / superseded), adjudicate the delta before doing work — don't verify ghosts (PR #131 lesson: check WO state + open PRs before pushing a delivery).
5. Proceed under §7; report per §12. **Round-start write-scope probe (r181, A5):** before any write-dependent delivery, verify the token's actual scopes with side-effect-free discriminators — `POST /git/refs` create+delete of a throwaway branch (201/204 = Contents:write, nothing persists); a comment POST with an **invalid empty body** (422 = Issues:write present, 403 = absent — nothing is created either way); `POST /pulls` with a nonexistent head (403 vs 422 discriminates PR-write). Never probe by posting real content into append-only channels. Prepare paste-ready artifacts up front when comment scopes are absent — not after a mid-round 403 (r181 lesson: the PAT lost Issues:write in the 2026-11-03 rotation and it surfaced mid-delivery).

## 7. Round Harness — seats and reasoning modes (map to the round, don't run everything)

- **SAT panel pattern:** deploy domain-expert seats matched to what is actually being viewed/reviewed at that moment (dependency work → npm supply-chain analyst; CI work → release engineer; accessibility → a11y specialist; money paths → payments risk; i18n → Indic NLP; and so on — invoke based on what the evidence in front of you demands). Every expert seat runs with a **1:1 adversarial shadow** whose job is to attack the expert's conclusions with pre-registered vectors. The chair does forensics.
- **Mode menu (pick per round, state which):** chess move-order — one major objective per round, the previous move proven before the next begins; CoT — per root-cause layer; ToT — at design branches; GoT — merging cross-seat dependencies; self-consistency — independent re-derivation of every load-bearing claim; step-back — round opener ("what does this gate/claim actually certify?"); ReAct — observe→act→re-observe loops; PAL/PoT — exit codes and machine output as proof; multi-agent debate/consensus — on contested calls only.
- **Post-round:** adversarial self-review ("what could this round have gotten wrong?"), then class every claim per §10.
- **Evidence-preservation gate (r181, A1):** when preserving third-party artifacts for review (`.ts.txt` candidates, screenshots, dumps), re-derive SHA-256 **from the stored blob via two independent endpoints** (raw + contents API) after committing, and record blob git-SHA + byte size beside the hash. A hash computed before upload is a claim, not evidence — r180 caught a preserved file whose recorded hash did not match its bytes (CUSTODY-1).
- **Sub-agent execution log (r181, A2):** any receipt asserting multi-agent work includes a table — seat/shadow name, task ID, agent ID, model, prompt digest, token count, and the disposition of every load-bearing claim (CONFIRMED / WEAKENED / FALSIFIED / adopted / rejected-with-reason). A shadow's claim is not evidence until the chair has re-verified or falsified it. Naming which seats had executed shadows vs chair-only verification is mandatory, not optional.
- **Route-liveness rule (r181, A4):** every money-path or farmer-facing API route ships with (a) a behavior test on the real SDK contract envelope — the `any`-typed admin client makes `tsc` structurally blind, only executed mocks catch destructuring regressions — and (b) an intake check that a *reachable* caller exists (grep callers + auth plumbing). A perfectly fixed route whose only frontend caller sends no Authorization header is a finding, not a delivery (r180 CTX-N1: `/api/farmer/context`'s sole consumer calls it unauthenticated).
- **Evidence artifacts (r181, A8–A11):** shadow prompts are archived verbatim with SHA-256 digests — a digest without its artifact is not evidence (A8). Local test evidence while CI is down pins node version, install command, lockfile state, and the workspace-hoisting caveat (A9). The branch introducing the execution-log standard carries a complete log at push time, including the shadow that reviewed that branch (A10). Probe/delivery failures are archived (status + body), not narrated (A11).

## 8. Failure, History & Merge Discipline (rulings of 2026-11-03, binding on all seats)

- **Failure taxonomy:** *transient* → one justified retry + hardening (backoff, pinned cache, deterministic env); flaky = test-infra bug, isolate + ticket. *deterministic* → root-cause fix in a new commit; never delete, skip, or weaken a test to go green. *pre-existing-on-main* → bisect proof in the PR + separate WO; keep the diff clean. *architectural* → kill the branch early (a 20-line fix that eats 3 days means the branch is wrong). Solve failures; kill only doomed methods; never kill evidence.
- **Red lines (review-bannable):** `continue-on-error: true` / `|| true` pressing down a red; deleting tests for green; re-run-until-green; a rebranded retry of a method that already failed.
- **Force-push:** own feature branch before review opens — OK, `--force-with-lease` only; after review opens — incremental commits + squash-merge; shared branches / `main` / protected refs — never (documented emergencies excepted). Verification binds the head SHA: a force-push during verification resets it and oracles re-run.
- **Green is a floor, not a verdict.** Green does not certify: coverage, gate topology (a lane that didn't run prints nothing — not success), threshold honesty (`--audit-level=high` green ≠ no vulnerabilities), design quality, environment equivalence, or test quality. **Merge gate = green + verification ledger + seats — never green alone.** A vacuous check (scanned nothing, swallowed its own assertions) is a finding, not a pass.
- **Vacuous-green pairing rule (r181, A3):** a string-presence eval that is green while its target has **no green behavior test** is a vacuous pass — file it as a finding, never count it as gate satisfaction. Evidence both ways from r180/r181: the `jayeon_evals.py` KYC probe passes on a route that 404s for every caller (`kyc_status` ⊂ `payout_kyc_status`; `"verified"` ⊂ the 403 error string), while the L7R probe failed a functionally-correct refactor that hid `BankAccountCrypto.mask` behind a helper parameter. Consequence: refactors keep grep-anchored literals reachable; behavior tests carry the truth; structural probes carry the trail.

## 9. Tool & Dependency Selection (at WO intake, before adopting anything new)

1. Enumerate candidates — **in-repo primitives first** (repetition/dedup before new dependencies).
2. **Freshness gate:** latest release date; archived/dead status (Notifee — archived 2026-04-07 — is the canonical miss); open advisories vs our own audit gate; breaking-change horizon.
3. **Fit:** rural-offline constraint, bundle size, platform matrix, license gate (RED blocks until waived, ADR-0007).
4. **Record in the WO:** choice, pinned version, why, and what was rejected — one table row.
5. Re-evaluate on trigger (new advisory / archived upstream / major version), not every round — no framework-hopping.

## 10. Verifier Discipline (how evidence is admitted)

- **Evidence classes — label every claim:** A machine-verified · B implemented-dormant · C known-red-assigned · D doc-debt · E never-tested. Counts over adjectives; narrative is not evidence.
- **Structure-equivalent checkout:** a local-harness finding enters a ledger only after reproduction in a checkout with the full workspace structure (2026-11-03 incident: a root-manifest-only audit fabricated "3 prod moderates").
- **Display artifacts:** consoles have eaten characters out of `[main]` four separate times. Byte-verify (ord) any anomalous text before acting on it.
- **Evidence durability:** evidence lives in repo artifacts and #103 receipts. Local sandbox directories are cache, not record — they get recycled.

## 11. End-User Validation Ladder (how we know it works for real users)

| Layer | Catches | State at r222 |
|---|---|---|
| L0 machine gates (14 lanes) | regressions, vulns, secrets | green at `d547acc` |
| L1 hermetic e2e (F-9 mock) | user flows, secrets-independent | landed (PR #133) |
| L2 synthetic personas | real-usage conditions: rural 2G/offline network emulation, i18n variants, cart lifecycle | partial → persona suite queued |
| L3 staging smoke on real deployment | deploy/config/env truth | dormant — awaits `STAGING_URL` (owner) |
| L4 canary / gradual rollout | blast radius of releases | absent (needs deploy pipeline decision) |
| L5 production telemetry | unknown-unknowns in real use | Sentry wired (client/edge/server + cron monitor); session replay = candidate |
| L6 real-device matrix / beta users | platform truth | never-tested (named residual) |

Each layer catches a different defect class. Climb as far as economics allow and **name the un-climbed layers in every confidence statement**. The professional ceiling is "verified to the limit of available evidence, residuals named and owned" — "100% confidence" is a marketing number.

## 12. Round Receipt Format (every round posts to #103)

Trigger · board state (SHA) · seats + modes used · evidence per claim (classed per §10) · decisions · named residuals · next move order. Append-only; corrections quote what they correct.
