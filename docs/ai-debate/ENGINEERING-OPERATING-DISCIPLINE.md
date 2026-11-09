# Engineering Operating Discipline — canonical policy (v2)

> **Status:** ADOPTED — effective 2026-11-09, by the human owner's merge of PR #155 (merge commit `5715b0e8ff8819f776ccef0d35cb9f57ce3278bb`). Provenance: v2 of the #154 v1 candidate, revised per Chair reconciliation R315 (#154/6734435773), incorporating the Z r312 (#154/6732340224) and Gemini r314 (#154/6732642369) independent reviews, the G-DOC-01 amendment (commit `0880e18`), and the Chair R316 revision (commit `3262dd9`); Chair R317 re-verification: PASS.
> **Baseline:** pre-adoption review baseline `main@a4a0d08ecd253e103c412325aa8a7fe1fc31e8f3`; current adoption baseline `main@5715b0e8ff8819f776ccef0d35cb9f57ce3278bb` (this document was adopted in that merge).
> **Scope:** this document is the single canonical operating-discipline policy for all AI seats and human operators on this repo. `AGENTS.md` keeps a short entry contract; `docs/ai-debate/PROTOCOL.md` governs the debate floor and cross-references this file; `.agents/AGENTS.md` keeps verification/DB details. Detailed rules live here, not in three copies.

## 1. Risk tiers (exactly four, no aliases)

Tier assignment weighs **blast radius, exposure, reversibility and uncertainty**. Methods are selected per tier — never a mandatory ritual; a role/hat is a perspective, not an agent invocation.

| Tier | Definition | Required process |
|---|---|---|
| **T1 Editorial** | docs/typos/non-behavioral changes | One executor; relevant lint/check only; no subagents, no debate |
| **T2 Routine** | isolated low-blast-radius fix | One executor + targeted automated oracle; no multi-agent panel by default; escalate only if the oracle exposes material uncertainty |
| **T3 Material** | multi-file, cross-service, significant user/operational impact | Relevant domain expertise + one independent skeptic where useful; bounded debate (normally ≤2 rounds) |
| **T4 Critical** | money, IAM, privacy, trust data, production database, security boundary, high-blast-radius release | Specialist proposer + independent adversarial reviewer + Chair adjudication + red-first acceptance suite + human owner decision where applicable; max 3 debate rounds |

**Hard ceiling:** Tiers 1–2 run as single-engineer turns with automated oracles — zero multi-agent debate or shadow ceremonies. No compulsory method theatre; invoke a method only where it changes the quality of evidence or the decision.

## 2. Decision rights

The **human owner** retains product, business, legal/privacy, release and production authority; AI seats advise and produce evidence. Perspective labels (CTO/SRE/QA/farmer advocate/…) are lenses, never fabricated agents or authorities. Non-delegable human boundaries include: DPDP legal conclusions, Telugu vernacular adequacy judgments, KVK agronomy thresholds, staging-cost decisions, identity backfill authorization, and FDATG data-authority/consent/retention decisions (qualified human/legal review where required). AI never merges its own work; the human merges.

## 3. Evidence and provenance (two axes)

Every load-bearing claim records **both** axes plus provenance metadata.

**Axis 1 — evidence basis:** source read · static analysis · local/disposable replay · CI · staging · production · real-user UAT · human decision.
**Axis 2 — validation state:** verified by the stated method · implemented-but-dormant · known-red · documentation-only · untested/assumed.

Source inspection alone must never be described as machine-verified. Skipped/missing checks are not green; CI is AUTOMATED only where the relevant workflow actually ran and its result is available.

**Provenance metadata per claim/receipt:** exact SHA, file:line or command+output, environment/build ID, fixture/data-set ID, timestamp, limitations — and **artifact durability**: `repository-tracked` / `GitHub-configured` / `sandbox-volatile`. Local sandbox files are cache, not record.

**Agent independence:** record actual model/provider, session/runtime/invocation ID, fresh-context status, and whether each shadow **RAN**. Same-model fresh-session ≠ different-provider review ≠ executable verification. Missing or quota-failed shadows are `NOT RUN / UNAVAILABLE`; no consensus claims from them. Subagent counts are never inferred from role labels.

**Reverse-engineering protocol (for the relevant scope only):** map forward execution/trust paths and backward data/writer/reader lineage across clients, identity, middleware/proxy, routes, RPCs, database roles/grants/policies, triggers, queues/jobs, providers, caches, logs and deployment configuration. Source, live catalogue, deployed runtime and UAT remain separate evidence layers (#152 is the gate for live-catalogue claims).

### 3.1 Legacy evidence-class mapping (backward compatibility)

Historical A–E receipts are **preserved exactly as written** — never silently reinterpreted. Where a historical claim materially matters, append a specific correction/interpretation note stating whether it was source-inspected or machine-executed. New receipts use the two axes (shorthand `A-Exec` / `A-Source` permitted only with explicit definitions).

| Legacy label | Historical meaning | Two-axis reading |
|---|---|---|
| A | machine-verified | basis=CI/replay **and** state=verified — else it was in fact A-Source (source read) |
| B | implemented-dormant | basis=source, state=implemented-but-dormant |
| C | known-red-assigned | state=known-red with an owner/issue |
| D | doc-debt | state=documentation-only |
| E | never-tested | state=untested/assumed |

## 4. Concurrency, locks and shared mutable state

- **GitHub Actions `concurrency`** — AUTOMATED **only** for Actions workflows/jobs sharing the same stable group (e.g. `cron-scheduler.yml` run-grouping). It does not lock interactive AI sessions or external schedulers.
- **Filesystem `O_EXCL` guard (sandbox-side)** — cooperative **same-incarnation advisory aid only**; empirically fail-open across sandbox recycles; never repository-tracked, never called a durable/cross-host lock. Optional aid, never a control claim.
- **Issue #103** — the durable receipt/audit trail, **not a lock**: comments and labels have no atomic compare-and-swap and are mutable by authorized token holders; check-then-post can race.
- **Agent execution (high-risk turns)** — owner-controlled one-active-proposer serialization is the primary control; explicitly pause overlapping scheduled work where necessary. Where owner-side control is unavailable, label it MANUAL/NOT-ENFORCED and do not claim exclusivity.
- **Git ref CAS** (create-ref/expected-SHA PATCH) — the only GitHub-native compare-and-swap, but it needs push authority, namespace, cleanup and tamper-resistance spec, and is tamper-removable while `main` is unprotected: **PILOT only after separate authorization**.
- **PostgreSQL money paths** — unique idempotency keys + transactionally atomic state transitions/row locks; **`SKIP LOCKED` is a queue-worker claiming pattern only**, never a universal lock. Durable cross-worker lease: deferred until #152 and an approved specific need/design.
- **OpenTelemetry** — correlation/observability only, never authorization or locking; adopt incrementally only with a real SDK/exporter and signal path.
- **Declared ≠ used:** `proper-lockfile`, `write-file-atomic` (and any other dependency) must not be relied on by declaration alone — no verified runtime call sites at this baseline means no runtime guarantee.

**Shared mutable state** = state either lane can write that the other lane's verdict depends on. Code review and testing may run in parallel only against the same immutable SHA/build/fixtures with separate outputs; a source change makes affected results STALE/DIFFERENT-SHA. Two proposer sessions for the same dispatch are **not parallel-safe**; collisions must stop (invocation failure), not produce duplicate deliverables.

## 5. Release, verification and end-user truth

- **Control labels:** every control is one of **POLICY** (written rule), **AUTOMATED** (machine-enforced, with the enforcing mechanism named), or **MANUAL-NOT-ENFORCED** (currently relies on discipline). See the control register (§7).
- **Branch protection:** `main.protected=false` at this baseline — "no direct push to main" is POLICY text, not machine-enforced, until the owner configures and API-verifies a branch protection/ruleset. Do not claim it is done.
- **Per work order record:** environment parity (local/staging/prod, build ID, migration baseline), rollback/forward-fix path, backups/restore, incident-response owner, and a cost ceiling. Release gates include fail-on-pristine tripwires, no suppressed reds, no re-run-until-green, full-workspace reproduction, and explicit staged file sets.
- **Oracle portability:** verification commands must be runnable on the platforms in use (portable paths; platform-specific invocation documented). A non-runnable command cannot be called an automated oracle.
- **Secret hygiene:** never print, commit, or pass tokens/credentials into subagents or prompts; tokens travel stdin/env only; fine-grained least-privilege per seat.
- **Rural-user truth:** Telugu-first critical error copy; 2G drop-and-retry resilience; offline/degraded paths for external AI/provider dependencies where the journey requires them. **L2 synthetic personas are not real-user UAT.** High-risk farmer-facing production readiness requires staging/production-shaped checks plus an assisted, consenting real-farmer pilot under the #152 plan (no real payouts during early pilots). Name un-reached L0–L6 layers in every confidence statement. Do not impose the costly panel on T1/T2 changes.

## 6. Failure register (integration rule)

New failure modes map to the existing recovery register before new finding IDs are created. Example (R315 §5): Gemini's stale-worker duplicate-settlement under 2G retries maps to the **#147** money/idempotency/queue register, with acceptance coverage for: request accepted but client ack lost; client retry with the same idempotency key; overlapping worker/cron execution; and proof of exactly one financial state transition / provider side effect (atomic DB transitions + unique idempotency constraints — not UI retry or scheduler concurrency groups).

## 7. Control register (live)

| Control | Label | Enforcing mechanism / honest boundary |
|---|---|---|
| Branch protection / required checks on `main` | MANUAL-NOT-ENFORCED | owner GitHub-settings action pending; API-verify before claiming |
| One-active-proposer serialization (high-risk) | MANUAL-NOT-ENFORCED | owner-side process; overlapping scheduled trigger pausing is owner-config |
| O_EXCL same-incarnation guard | MANUAL-NOT-ENFORCED (cooperative aid) | sandbox-local; fail-open across recycles |
| #103 append-only receipts | POLICY | convention enforced by review; comments mutable by token holders |
| Actions concurrency groups | AUTOMATED | GitHub Actions, same stable group, Actions runs only |
| CI gates (evals, SCA, tsc, behavioral PG) | AUTOMATED | only where the workflow actually ran; skipped ≠ green |
| Debate round budgets / P-rules | POLICY | PROTOCOL.md; review-enforced |
| Labels-as-state | POLICY (advisory) | authoritative record = receipt history + verified artifacts |
| L0 machine gates | AUTOMATED | eval suite lanes |
| L3–L6 user-validation layers | MANUAL-NOT-ENFORCED / absent | staging URL, deploy pipeline, beta users pending — named residuals |

## 8. Resolved conflicts (binding changes this draft makes)

1. **CoT naming:** root `AGENTS.md` §7's "CoT" mode label is renamed to a concise auditable rationale/root-cause decomposition method. Private chain-of-thought is never requested, exposed, or simulated; record concise auditable rationale and evidence instead.
2. **"Label IS the state" demoted:** `PROTOCOL.md` §3 wording corrected — labels are advisory indicators; the authoritative record is the receipt history plus verified artifacts, and even that is an append-only operating convention rather than immutable platform enforcement.
3. **Single canonical policy:** this document supersedes duplicated operating-discipline text; `AGENTS.md` keeps the short entry contract; `PROTOCOL.md` cross-references; `.agents/AGENTS.md` keeps verification/DB details only. No new dependencies without evidence.
4. **Previously omitted controls included:** incident-response ownership, environment parity basis, per-WO cost ceiling, governance-change rollback (§9), token hygiene (§5).

## 9. Governance rollback plan

Revert = one command: `git revert <merge-commit-sha>` on the adoption merge (or close this PR unmerged — no other artifact changes). `AGENTS.md`/`PROTOCOL.md`/`.agents/AGENTS.md` return byte-for-byte to their pre-PR state at `a4a0d08`; no data, settings or code artifacts are touched by this change set, so no deeper rollback exists or is needed.

---

*Prepared by Z (GLM seat) per Chair R315 §7; synthesizes #154 v1 candidate, Z r312 review, Gemini r314 cold-start review, and the binding Chair R315 reconciliation. Baseline `main@a4a0d08`. Docs-only: no code, migrations, settings or branch-protection changes.*
