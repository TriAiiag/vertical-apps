# AGENTS.md — Jayeon OS / vertical-apps (Root Entry Contract)

This is the root-level entry contract for **all AI agents** (implementation seats, verification seats, adversarial shadows, sub-agents) working in this repository. Four documents bind you, in this order of precedence for disputes:

1. [`docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md`](docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md) — the canonical operating policy (risk tiers, two-axis evidence model, concurrency/lock rules, control register, release and end-user-truth gates).
2. [`docs/ai-debate/PROTOCOL.md`](docs/ai-debate/PROTOCOL.md) — the multi-AI debate floor (no AI writes code before a proposal is debated and approved; no AI approves its own work); debate procedure defers to the canonical operating policy.
3. [`.agents/AGENTS.md`](.agents/AGENTS.md) — Production Verification Protocol + Database Engineering & Supabase Migration Protocol (verification/DB-specific procedures).
4. This file — the governance layer (board structure, system of record, non-negotiables) and repo entry/navigation.

Where domain-specific safety rules conflict, use the stricter rule; escalate unresolved conflicts to the human owner.

**Operating discipline (canonical):** [`docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md`](docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md) — risk tiers (T1 editorial → T4 critical; classify every task before starting), two-axis evidence model, concurrency/lock rules, control register (POLICY / AUTOMATED / MANUAL-NOT-ENFORCED), release and end-user-truth gates. Detailed rules live there; this file stays the short entry contract.

## 1. System of Record

- GitHub Issue **#103** is the durable dispatch/receipt audit log. Every work order (dispatch) and every delivery (receipt) is a comment there. Chat transcripts and local sandboxes die; #103 survives. Receipts are append-only by operating convention — GitHub does not make issue comments immutable and does not provide an atomic lock.
- Receipts are **append-only** and **reproducible**: every claim ships with the command that proves it. A receipt that overstates scope is a protocol violation, not a style issue.
- Never edit history. Corrections are new comments that quote what they correct.

## 2. Board Structure (Self-Organizing Agent Teams)

- Work flow: chair dispatch → implementation seat → chair verification (independent oracle re-run + multi-seat review with adversarial shadows — tier-proportional per §7; T1/T2 rounds run without a shadow panel) → merge. No seat merges its own work; merge authority is reserved to the human owner (AI seats open a PR and stop).
- Verification seats convention: delivery lead, PostgreSQL/Supabase security, rural-AP commerce + Telugu linguistics, Next.js/frontend — each with a 1:1 adversarial shadow pass on T3/T4 rounds (T1/T2 stay under the §7 zero-ceremony ceiling). Disagreements are resolved by evidence (byte-level chase, second reproduction), not seniority.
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
| Operating discipline (canonical) | `docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md` |
| Verification + DB protocol | `.agents/AGENTS.md` |
| Known issues not yet in evals | `.agents/NEW_FINDINGS.md` |
| Eval suite | `.agents/evals/jayeon_evals.py` |
| Static code analysis | `sca_v2.py` (repo root) |
| Catch patterns by domain | `.agents/catch-patterns.md` |
| Adopted stage/view/safeguard decisions | Issue #103 tail (latest adjudication — §6.1) |

## 6. Session Bootstrap (every seat, every session — this section replaces re-instruction)

1. Read this file, then the tail of Issue **#103** — the latest adjudication defines the current board state. Chat memory and local sandboxes die; this file and #103 survive.
2. **State-refresh from the API, never from memory**: main HEAD SHA, lane results, open PRs, WO issue states.
3. **Credentials protocol** (chair): PAT lives sandbox-side at `~/.ghtoken-pat`, mode 600. Never echo it, never pass it to subagents, never commit it. On rotation: fine-grained, minimal scopes, MUST include `Checks: read` (a PAT without it 403s the check-runs API — regression on record 2026-11-03).
4. If a queued task's target has already moved (merged / closed / superseded), adjudicate the delta before doing work — don't verify ghosts (PR #131 lesson: check WO state + open PRs before pushing a delivery).
5. Proceed under §7; report per §12.

## 7. Round Harness — seats and reasoning modes (map to the round, don't run everything)

- **SAT panel pattern:** deploy domain-expert seats matched to what is actually being viewed/reviewed at that moment (dependency work → npm supply-chain analyst; CI work → release engineer; accessibility → a11y specialist; money paths → payments risk; i18n → Indic NLP; and so on — invoke based on what the evidence in front of you demands). Where the assigned risk tier and work order call for it (normally T3/T4), the expert seat runs with a **1:1 adversarial shadow** whose job is to attack the expert's conclusions with pre-registered vectors; T1/T2 changes stay under the canonical zero-ceremony ceiling and get no shadow panel. The chair does forensics.
- **Mode menu (pick per round, state which):** chess move-order — one major objective per round, the previous move proven before the next begins; root-cause rationale layers — concise auditable rationale/root-cause decomposition (private chain-of-thought is never requested, exposed or simulated); ToT — at design branches; GoT — merging cross-seat dependencies; self-consistency — independent re-derivation of every load-bearing claim; step-back — round opener ("what does this gate/claim actually certify?"); ReAct — observe→act→re-observe loops; PAL/PoT — exit codes and machine output as proof; multi-agent debate/consensus — on contested calls only.
- **Post-round:** adversarial self-review ("what could this round have gotten wrong?"), then class every claim per §10.

## 8. Failure, History & Merge Discipline (rulings of 2026-11-03, binding on all seats)

- **Failure taxonomy:** *transient* → one justified retry + hardening (backoff, pinned cache, deterministic env); flaky = test-infra bug, isolate + ticket. *deterministic* → root-cause fix in a new commit; never delete, skip, or weaken a test to go green. *pre-existing-on-main* → bisect proof in the PR + separate WO; keep the diff clean. *architectural* → kill the branch early (a 20-line fix that eats 3 days means the branch is wrong). Solve failures; kill only doomed methods; never kill evidence.
- **Red lines (review-bannable):** `continue-on-error: true` / `|| true` pressing down a red; deleting tests for green; re-run-until-green; a rebranded retry of a method that already failed.
- **Force-push:** own feature branch before review opens — OK, `--force-with-lease` only; after review opens — incremental commits + squash-merge; shared branches / `main` / protected refs — never (documented emergencies excepted). Verification binds the head SHA: a force-push during verification resets it and oracles re-run.
- **Green is a floor, not a verdict.** Green does not certify: coverage, gate topology (a lane that didn't run prints nothing — not success), threshold honesty (`--audit-level=high` green ≠ no vulnerabilities), design quality, environment equivalence, or test quality. **Merge gate = green + verification ledger + seats — never green alone.** A vacuous check (scanned nothing, swallowed its own assertions) is a finding, not a pass.

## 9. Tool & Dependency Selection (at WO intake, before adopting anything new)

1. Enumerate candidates — **in-repo primitives first** (repetition/dedup before new dependencies).
2. **Freshness gate:** latest release date; archived/dead status (Notifee — archived 2026-04-07 — is the canonical miss); open advisories vs our own audit gate; breaking-change horizon.
3. **Fit:** rural-offline constraint, bundle size, platform matrix, license gate (RED blocks until waived, ADR-0007).
4. **Record in the WO:** choice, pinned version, why, and what was rejected — one table row.
5. Re-evaluate on trigger (new advisory / archived upstream / major version), not every round — no framework-hopping.

## 10. Verifier Discipline (how evidence is admitted)

- **Evidence classes — label every claim:** A machine-verified · B implemented-dormant · C known-red-assigned · D doc-debt · E never-tested. Counts over adjectives; narrative is not evidence. **New receipts use the two-axis model (evidence basis × validation state) in the discipline doc §3**; historical A–E labels are preserved as written — append a correction note, never reinterpret (A split: A-Exec = machine-executed, A-Source = source read). Artifact durability is recorded per claim: repository-tracked / GitHub-configured / sandbox-volatile.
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
