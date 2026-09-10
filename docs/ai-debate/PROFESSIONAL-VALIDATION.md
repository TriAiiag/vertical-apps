# PROFESSIONAL VALIDATION MEMO — Are our solutions the professional way?

> **The question (owner's words):** *"how sure [are] the solutions which you
> find [are] professionals' way and they work in real world, not re-inventing
> where if there are any open source repos or primitives were there."*
>
> **Hats worn while writing:** principal engineer (industry-practices auditor)
> + skeptic. Web-verified 2026-09-10 (8 searches; citations inline and in §8).
> This memo audits OUR OWN artifacts with the same adversarial standard we
> apply to others'.

---

## 1. How "professional way" is judged (the method)

Four tests, applied to every artifact we built. A solution passes only if all
four hold:

1. **Provenance** — the *pattern* is established industry practice, ideally
   documented by a first party (a framework's own docs, a major-engineering
   blog, a shipping product). "I invented a workflow" fails; "I implemented a
   documented workflow in repo-specific glue" passes.
2. **Empirical status** — we distinguish **executed** (we ran it; receipts
   exist) from **dry-run-proven** (we ran everything the sandbox allows) from
   **written-not-run** (blocked by an honest constraint). Every artifact below
   states which.
3. **Retirement plan** — each bespoke piece names the standard tool that
   replaces it once the environment allows (PAT/CI/Postgres). Professionals
   write runbooks that retire; amateurs write frameworks that accrete.
4. **Boringness where it counts** — no custom infrastructure where a standard
   exists without a written justification (protocol rule P11).

The headline answer: **every pattern we used is proven industry practice;
at least four artifacts have drop-in open-source successors and are flagged,
ranked, for replacement; the rest is glue that has no drop-in equivalent and
is scheduled to retire.** The residual risk is concentrated in exactly two
unexecuted legs (push/PR, DB probes) — both gated, neither assumed.

---

## 2. Artifact-by-artifact audit

### 2.1 Landing pipelines (`round13_reanchor_phase7.sh`, `round15_money_truth.sh`)

**What they do:** fetch with credential hygiene → verify base → worktree →
apply packs → renumber migrations → run 4–6 gates (tripwires, behavioral
suite, parse, full `tsc -b`) → staged-set assertion → commit → push → PR via
API. (Stack note: this repo is raw SQL in dual Supabase trees, no ORM.)

- **Provenance:** PASS. Every stage is a documented primitive: release
  runbooks and branch-landing via PRs are universal practice; `git worktree`
  for isolated verification is documented git; push-via-credential-helper
  (GIT_ASKPASS) and API-auth-via-stdin (`curl -K -`) are the documented
  mechanisms both tools expose for exactly this.
- **Empirical:** dry-run-proven end-to-end on real refs (R13: 29/29 tripwires,
  commit `3103c07`; R15: commits `ae21217`+`c7eee53`, 150P/27S/0F, tsc clean).
  The push/PR leg is written-not-run (no PAT) — **stated, not hidden**.
- **Retirement:** the pipelines are single-use by design (they land a specific
  branch and retire). The durable home for their gates is CI (§2.4).
- **Verdict:** professional glue. Not reinvention — no OSS tool performs
  "rebase-land a raw-SQL migration pack (dual Supabase trees) onto a moved
  main with renumbering"; the industry-standard alternative for that exact
  need is the manual renumber every migration framework documents (§2.2),
  which is what the script automates.

### 2.2 Migration renumbering (20260825000009-12 → 20260828000000-03)

**What it does:** renames migration files in both trees so the pack applies
cleanly onto a main that has moved.

- **Provenance:** PASS. Squashing/consolidating migrations and adjusting
  their ordering numbers is documented practice (Django's migration docs
  cover squashing and dependency rewriting; the Django/Stack-Overflow
  community treats renumber-on-squash as routine). The monotonic
  timestamp/serial naming convention that makes renumbering safe is shared
  by **Flyway** (versioned migrations with documented duplicate-version
  conflict handling), **Liquibase** changesets, **golang-migrate**,
  **dbmate**, **node-pg-migrate**, and **graphile-migrate**. This repo
  uses raw SQL in two Supabase trees and no ORM — the same convention
  applies unchanged.
- **Empirical:** the renumber is dry-run-proven (renumbered files applied in
  the worktree; 20260828 set asserted; collisions checked). The final
  "applies on live main" leg is part of the gated push.
- **Retirement:** none needed — renumbering is an event, not infrastructure.
  The P2 successor is **centralizing to a single migration tree**
  (Supabase is one database; the dual-tree is legacy shape kept for
  reviewability), the pattern used by every monorepo-friendly tool above.
- **Verdict:** standard practice, correctly applied. Zero reinvention.

### 2.3 Tripwires (29 phase-7 + 30 R15, fail-on-pristine / pass-with-fix)

**What they do:** behavioral tests that are asserted to FAIL on the clean
base and PASS with the pack — plus mutation-tested (3 blind spots found and
closed in R15).

- **Provenance:** PASS. "A test that cannot fail is not a test" is the
  oldest rule in software testing; **mutation testing** (killing mutants with
  your test suite) is an established discipline (mutation testing literature
  and tools). Our fail-on-pristine check is a lightweight, per-fix
  falsifiability proof of the same principle.
- **Empirical:** executed both directions, multiple times, with receipts
  (29F/1S → 30/30 for R15; 29F → 29/29 for phase-7).
- **Retirement:** the tripwires graduate INTO the repo's CI as required
  checks (they already live as pytest/JS files inside the repo on the
  branch). No replacement needed — they become the permanent suite.
- **Verdict:** the single most industry-aligned thing we built. Also the
  cheapest; also the one that caught the most lies.

### 2.4 The gate ladder (parse → typecheck → behavioral → lint → DB probes)

**What it does:** GATE 3 (TS parse) → GATE 4 (`npx tsc -b --noEmit`) →
behavioral suite → husky lint → sqlfluff (SQL lint, part of the historical
gate set) → 27 DB probes. The repo also owns a Playwright E2E layer under
`apps/os-gateway` (`playwright.config.ts`, `tests/e2e/critical.spec.ts`,
`tests/smoke/{checkout,track}.spec.ts` — coverage not yet inventoried) —
the natural home for the persona-tier "every button works" checks that
currently have no automation, and a standard one (Playwright is the
defacto industry E2E tool).

- **Provenance:** PASS. This is the standard static-analysis ladder every
  large TypeScript shop runs in CI; `tsc --noEmit` as a gate is first-party
  documented. GATE 4 exists because parse-clean ≠ type-clean — we learned
  this the hard way (5 type errors hid behind parse-clean), and the fix
  (run the deepest affordable gate) is exactly what CI doctrine prescribes.
- **Empirical:** all gates executed locally with logs (except DB probes —
  gated on Postgres).
- **Retirement:** **branch protection + required status checks** on GitHub
  is the professional home; the local scripts remain pre-push convenience.
  This is one of our two flagged replacements (§4).
- **Verdict:** right pattern, right order, temporary home — stated as such.

### 2.5 DB probes (27 SQL assertions, `round13_db_probes.py`)

**What they do:** assert schema contracts (CHECK constraints, RLS policies,
RPC existence, zero-sum ledger, migration-set applied) against a live
Postgres/Supabase.

- **Provenance:** PASS as a runbook, PARTIAL as infrastructure. Schema/data
  assertion testing is mature: **pgTAP** is the standard in-database unit
  testing framework — and **Supabase's own docs recommend pgTAP** for exactly
  this use case. dbt's `unique`/`not_null`/`accepted_values` tests are the
  same idea for the data-warehouse world; sqitch has `verify`.
- **Empirical:** written, reviewed, and dry-compiled — **never executed**
  (no Postgres in sandbox). This is the second gated leg.
- **Retirement:** **port to pgTAP** as repeatable in-repo tests once a
  database is available; keep the one-shot script as the bootstrap runner.
  Flagged replacement #2 (§4).
- **Verdict:** the pattern is professional; the tool is honest-but-imperfect.
  A one-shot verification runbook in raw SQL is defensible (it is what
  migration-verification runbooks look like in practice); the *durable*
  professional form is pgTAP, and we say so rather than pretend otherwise.

### 2.6 Staged-set assertion (commit contains exactly the N expected files)

**What it does:** before commit, asserts the staged file set equals the
expected list byte-for-byte; refuses otherwise.

- **Provenance:** PASS as an incident response. The general professional
  home is **pre-commit** (the open-source hook framework — pre-commit.com)
  plus **CODEOWNERS** plus branch protection. A one-shot
  exact-set assertion for one risky commit is incident-runbook practice.
- **Empirical:** executed in anger (R10's `git add .` shipped a scratch dir;
  since then, every landing used pathspecs + staged-set assertion; R13/R15
  commits verified zero-pollution).
- **Retirement:** branch protection with required CI; pre-commit for local
  hooks. Flagged as future replacement, not urgent.
- **Verdict:** justified glue born from a real incident. The industry's
  long-term answer is policy-in-CI; ours is the runbook form of the same
  discipline.

### 2.7 Credential hygiene (GIT_ASKPASS helper; `curl -K` stdin; tokens never in argv/URL/logs)

- **Provenance:** PASS — both are the documented mechanisms of the tools
  themselves; secret-hygiene (no secrets in argv/logs) is baseline SRE
  practice (OWASP secrets management guidance).
- **Empirical:** used live since round 10, incident-free.
- **Retirement:** fine-grained PATs / GitHub App credentials per AI (protocol
  P9), or OIDC in CI where possible.
- **Verdict:** standard, no reinvention.

### 2.8 Multi-hat adversarial loop + this protocol (hats, skeptic passes, claude loop, debate)

- **Provenance:** PASS as an operating pattern with named real-world
  counterparts: Claude Code GitHub Actions (agents in issue/PR threads),
  Copilot code review (agent PR reviewer, GA), Devin Review (multi-agent PR
  review), AutoGen/ChatDev/MetaGPT (open-source multi-agent debate
  frameworks), and Du et al. 2023 (arXiv 2305.14325) for multiagent debate
  improving factuality. Our round budgets and anti-sycophancy devices are
  our engineering on top — disclosed as such in the protocol §8.
- **Empirical:** 15 rounds executed; calibration record published (4 wrong
  agent claims in R9; 5 type errors + dropped dep found in our own R15 pack).
- **Retirement:** none — this is the process layer, and it composes with the
  products above rather than competing with them.
- **Verdict:** the process is the industry's emerging direction, run with
  more explicit guardrails than most. The guardrails exist because we hit
  the failure modes they prevent.

### 2.9 The repo's existing CI (inventory we revive, not replace)

Ten workflows already live in `.github/workflows/`: `ci.yml`, `eval.yml`,
`behavioral-evals.yml`, `a11y.yml`, `npm-audit.yml`, `secrets-scan.yml`,
`semgrep.yml`, `sql-ratchet.yml`, `db-drift-monitor.yml`, `db-security-lint.yml`.
That is more policy-as-code than most repos this size carry — the professional
move is revival, not reinvention. Today several of those gates are partially
dead: the branch filter `branches: ain]` (a typo'd filter that silently stops
the workflow firing) is live in `ci.yml` and `eval.yml` plus the push legs of
a11y/secrets-scan/semgrep (verified on disk, R15/R16), and ESLint runs with
continue-on-error. Fixing those two defect classes and wiring the tripwires,
probes, and Playwright layer in as required checks converts the whole ladder
from local scripts to enforced CI — flagged replacement #1, executable the
day a PAT lands. A CI Postgres service container (file 4 §I) even removes the
"waiting for a user-hosted Postgres" state for the probe leg.

---

## 3. The reinventing-wheel test (direct answer)

> Did we rebuild something an open-source repo already gives us?

| Our artifact | Drop-in OSS successor? | Verdict |
|---|---|---|
| Landing pipeline scripts | No — no OSS tool does "rebase-land a migration pack with renumbering + gates" | **Justified glue, single-use, retires after landing** |
| Migration renumbering | No tool needed — manual practice documented by Django et al. | **Standard practice, automated** |
| 29+30 tripwires | They ARE tests (pytest/JS) — they graduate into CI as required checks | **Already the standard form** |
| Gate ladder | Yes: CI required checks (+ pre-commit locally) | **Flagged replacement #1 — when PAT enables branch protection** |
| 27 DB probes | Yes: **pgTAP** (recommended by Supabase's own docs) + a CI Postgres service container to host them | **Flagged replacement #2 — when Postgres is available (CI counts)** |
| Lockfile desync handling | Yes: **Renovate / Dependabot** (keeps manifests and lockfile in lockstep, PRs the drift) | **Flagged replacement #3** |
| Staged-set assertion | Yes: pre-commit + CODEOWNERS + branch protection | **Incident-runbook form; future replacement flagged** |
| Credential handling | No — already using the tools' own documented mechanisms | **Standard** |
| AI-debate protocol | Partial: claude-code-action / Copilot-review provide the GitHub-agent rail; the protocol is our policy on top | **Composes with products, doesn't compete** |

**The two-sentence answer:** at least four replacements are flagged, ranked
by value: (1) DB probes → **pgTAP**, hosted by a CI Postgres service
container; (2) one-shot gate scripts → **branch protection + required CI
checks** (+ a small file-set guard job); (3) the `npm ci` lockfile desync →
**Renovate/Dependabot** keeping manifest and lockfile in lockstep; (4) the
DB-verification unblocker itself → CI service containers, which removes the
"waiting for a user-hosted Postgres" state entirely. Everything else either
*is* a standard practice (renumbering, tripwires, credential hygiene, the
analysis ladder) or is single-use runbook glue that retires after use — the
professional shape: **boring primitives, honest gates, artifacts that know
how to die.**

---

## 4. Confidence summary (what "how sure" means, precisely)

| Leg | Status | Confidence |
|---|---|---|
| Local gates (tripwires, behavioral, typecheck, lint, parse) | Executed, receipts kept | **High** |
| Bundle/pack integrity (hashes, file sets) | Executed (SHA-256 24/24, 30e1bab9…/260a651b…) | **High** |
| Historical live-main state (9b00bd2, PRs #25/#26) | Verified 2026-09-05 with read PAT; not re-fetchable since | **High but dated** |
| Push + PR creation leg | Written, pattern-standard, **never executed here** | **Medium until PAT** |
| 27 DB probes | Written, reviewed, **never executed here** | **Medium until Postgres** |
| End-to-end money correctness | Not yet meaningful — payouts empty-by-construction until D-1 decided | **Gated on a business decision** |

What would change each number (the falsifiers): a PAT turns the push leg
executed (one run of `round15_money_truth.sh`); a Postgres URL — or a CI
workflow with a Postgres service container, which needs no user hosting —
turns the probes executed; the 5-farmer session (E3) converts the
audience-fit judgment into evidence. Nothing else on the board is blocked on
belief.

---

## 5. What we deliberately did NOT do (the negative space)

- **No history rewriting** (no `git-filter-repo`, no force-push plans): the
  repo is private, single-database, and the safer landing is a normal PR.
  History surgery is a real OSS tool (git-filter-repo) used for real reasons
  (secrets, size) that we do not have. Choosing the boring option when the
  exciting one exists is itself the professional move.
- **No framework-building:** none of our scripts grew a config format, a
  plugin system, or a second consumer. Every one targets a specific landing
  and retires. (The exception — the protocol document — is policy, not code.)
- **No parallel test-infra:** we run the repo's own suites (jest, behavioral
  evals, husky) rather than maintaining a shadow harness. The tripwires plug
  INTO the existing suite's format.
- **No monorepo-tooling migration** (no Turborepo/Nx adoption): the repo is small
  enough that build orchestration is not a bottleneck; adding heavyweight
  tooling now would be reinventing a solution for a problem we don't have.

---

## 6. The honest limits of this memo

This memo grades our work against industry practice — it cannot grade
against outcomes we have not yet been able to produce. Two legs are unproven
by environment, not by argument (push, DB). One leg is unproven by decision
(payout creation). The memo's confidence in the *method* is high because the
method's failure modes were exercised on real defects (R9's wrong claims,
R15's type errors, R10's pollution incident); its confidence in *outcomes*
stops exactly where the evidence stops. That boundary is the professional
way, and we keep it explicit in every document we ship.

---

## 7. Sources (web-verified 2026-09-10)

1. Django documentation — Migrations (squashing/renumbering): docs.djangoproject.com/en/stable/topics/migrations/
2. Supabase documentation — pgTAP unit testing: supabase.com/docs/guides/database/testing
3. pgTAP: pgxn.org (pgTAP: unit testing for PostgreSQL); capitalone.com and aws.amazon.com engineering writeups
4. pre-commit framework: pre-commit.com; github.com/pre-commit/pre-commit
5. Claude Code on GitHub Actions: code.claude.com (docs); codingnomads.com and academy.claude.com guides
6. GitHub Copilot code review: docs.github.com; github.blog (Copilot code review GA + custom instructions)
7. Devin Review / Devin API: docs.devin.ai; cognition.com (Devin 101: automatic PR reviews)
8. AutoGen (Microsoft): microsoft.github.io/autogen; ChatDev 2.0: github.com (OpenBMB/ChatDev)
9. Du, Li, Torralba, Tenenbaum, Mordatch — *Improving Factuality and Reasoning in Language Models through Multiagent Debate*: arxiv.org/abs/2305.14325

(Where a claim above matters to a decision, treat the URL list as the
verification path — re-check rather than trust; that is rule P2 applied to
ourselves.)
