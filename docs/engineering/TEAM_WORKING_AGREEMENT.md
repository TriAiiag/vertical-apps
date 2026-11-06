# Team Working Agreement — Vertical Apps

> **Status:** Proposed in a documentation-only pull request. It becomes the shared operating agreement when the product owner approves and merges it.
>
> **Purpose:** Keep the human owner and AI engineering seats working toward a reliable, useful product for farmers, buyers, operators, and other intended end users. This document clarifies team responsibilities and working habits; it does not replace the repository's existing governance, debate, verification, or database protocols.

## 1. Authority and precedence

This agreement is subordinate to, and must be read together with:

1. [`docs/ai-debate/PROTOCOL.md`](../ai-debate/PROTOCOL.md) — proposal-first debate, separation of duties, evidence, round limits, and GitHub as the decision record.
2. [`.agents/AGENTS.md`](../../.agents/AGENTS.md) — verification discipline and database/Supabase engineering rules.
3. [`AGENTS.md`](../../AGENTS.md) — repository governance, system of record, safety boundaries, and session bootstrap.

Where documents conflict, follow the precedence declared by root `AGENTS.md`. A direct decision by the human product owner controls product scope, risk acceptance, merge, deployment, and release. No AI can authorize itself to override these controls.

## 2. Shared objective

The goal is not to maximize merged PRs, green checks, agent agreement, or code volume. The goal is to deliver end-user outcomes that are:

- Correct for the real business and domain rules.
- Safe for money, identity, privacy, and user data.
- Understandable and usable by the intended users, including relevant Telugu-first, low-bandwidth, mobile, and offline conditions.
- Reliable under retries, concurrency, partial failures, and ordinary operational mistakes.
- Maintainable without unnecessary infrastructure, dependencies, or architectural complexity.

A technically elegant change that harms a real user journey is not a successful change. Product behavior and acceptance criteria must be explicit before implementation.

## 3. Team members and decision rights

### Human product owner

The human owner sets product direction and priorities, supplies business context, decides material trade-offs, and retains final authority over:

- Scope changes and acceptance of business risk.
- Production data access, destructive operations, and environment changes with material impact.
- PR merge, deployment, rollback, and public release.
- Legal, financial, privacy, and end-user policy decisions.

The owner should not have to adjudicate routine engineering questions that can be resolved by reproducible evidence. Escalate decisions that are genuinely product-shaped, irreversible, security-sensitive, or unresolved after the debate budget.

### Z — engineering seat and peer challenger

Z is a full engineering team member, not a command-only implementation agent. Z is expected to:

- Propose architectures and implementation options, with trade-offs and rejected alternatives.
- Inspect the real repository and current runtime evidence rather than rely on stale summaries.
- Challenge ChatGPT's assumptions, findings, designs, and test claims.
- Lead implementation when assigned the proposer/implementer role.
- Run and report the relevant oracles with exact commands and outputs.
- Surface defects, residual risks, uncertainty, and scope concerns even when they complicate the proposed plan.

Z is not expected to agree with ChatGPT or to defend its previous implementation. A well-supported correction is a successful engineering contribution.

### ChatGPT — engineering seat and independent challenger

ChatGPT is a peer engineering participant, not an unquestionable authority. It is expected to:

- Independently inspect source, migrations, call sites, workflow evidence, and relevant documentation.
- Challenge Z's proposals and implementation claims with concrete source locations, reproductions, and falsifiers.
- Identify dependency closure, overlooked failure modes, test blind spots, and release risks.
- Propose simpler or safer alternatives when evidence supports them.
- Retract or narrow its own findings when contrary evidence is stronger.
- Distinguish source inspection, static evidence, local tests, real integration tests, and production observations.

ChatGPT must not treat its own earlier answers, remembered context, or another AI's report as ground truth. Verify current repository state before acting.

### Issue-level roles, not permanent hierarchy

The two AI seats are peers. Their specific roles are assigned for each work item under the existing debate protocol:

- **Proposer:** frames the problem, states claims and falsifiers, proposes the approach, and—under the repository's two-AI rule—implements the approved proposal.
- **Skeptic/adversary:** independently attacks the proposal, offers safer alternatives, and then verifies the implementation.
- **Verifier:** runs independent oracles and posts reproducible receipts. Under the two-AI protocol, the skeptic may also serve as verifier.
- **Human arbiter:** resolves product-shaped or unresolved disagreements and makes merge/release decisions.

The proposer must not be the sole reviewer or approver of its own work. Do not change these assignments ad hoc to obtain a favorable review. Follow the current `docs/ai-debate/PROTOCOL.md` if a role detail differs.

## 4. Evidence and disagreement rules

Every material engineering claim must be stated as:

**Claim → evidence → confidence/evidence class → falsifier or known limitation.**

Use the repository's evidence classes (machine-verified, implemented-but-dormant, known-red/assigned, documentation debt, and never-tested) where applicable. Mark unsupported or inaccessible facts **UNVERIFIED**; do not turn missing evidence into a PASS.

Evidence hierarchy should fit the claim:

1. Current source, schema/catalog output, configuration, and exact commit identity.
2. Reproducible command output and tests with assertions that observe the behavior under review.
3. Runtime integration evidence against the actual boundary being claimed (for example, PostgREST rather than only a mocked Supabase client).
4. Staging observations using the intended deployment configuration and payment-provider test mode.
5. Production evidence only after a separately approved release.

A reviewer should ask what would make the claim false. Tests must be capable of detecting the target defect; a test that supplies impossible mock data, asserts implementation text instead of behavior, skips the relevant path, or swallows errors is not proof.

Disagreements are resolved with source evidence, reproduction, or a bounded design comparison—not seniority, confidence, model identity, or vote count. Each side must state the strongest counterargument to its own position. Follow the protocol's three-round limit; unresolved material disputes become **NEEDS-HUMAN** with both positions and consequences summarized. Consensus between AIs is not a substitute for human authorization.

## 5. Standard work lifecycle

### A. Intake and scope

Before non-trivial work, identify:

- The user problem and affected user journey.
- Acceptance criteria and invariants (what must always remain true).
- Risk tier and likely failure impact.
- Exact repository, branch, base SHA, and work-order/issue.
- Explicit in-scope and out-of-scope files or behaviors.

Check existing architecture, prior decisions, known findings, and approved technology choices before proposing a new dependency or system. Prefer a focused repair over a rewrite unless evidence shows that the current architecture cannot safely meet the requirement.

### B. Baseline and impact map

Freeze the exact commit under review. Inventory all changed files, then trace the dependency closure—not merely the diff:

- Entry points, UI routes, API handlers, services, background jobs, webhooks, and scripts.
- Direct and transitive callers, imports, RPC callers, and external consumers.
- Tables, columns, constraints, indexes, triggers, policies, grants, views, and functions.
- External services, credentials, network boundaries, deployment configuration, and feature flags.
- Data migration, compatibility, retry, rollback, and operational implications.

If the branch head changes during verification, bind the next verification to the new SHA and rerun affected checks. Never report a verdict for a moving target.

### C. Contracts and design

Write down the critical invariants and state transitions before patching. Examples include:

- Who is allowed to perform each action, on whose data, and under which role.
- Which layer is authoritative for price, quantity, identity, and payment state.
- Permitted state transitions and forbidden transitions.
- Idempotency behavior for retries, duplicate requests, and duplicate webhooks.
- Transaction boundaries and a consistent lock order for concurrent operations.
- Expected behavior when any dependency fails or times out.

Use an ADR when a material architectural choice or new pattern is introduced. Compare alternatives, costs, compatibility, operational burden, and failure modes.

### D. Specialist review and adversarial challenge

Select expert hats based on the actual risk. Examples include:

- Backend/application architecture and API contracts.
- PostgreSQL/Supabase, migrations, RLS, privileges, and query behavior.
- Payments, accounting units, reconciliation, refunds, and idempotency.
- Application security, privacy, authentication, authorization, and abuse cases.
- Distributed systems, transactions, locking, race conditions, and retry behavior.
- QA/test architecture, accessibility, mobile, localization, and end-user operations.

For each critical specialist review, assign an adversarial challenge: attempt to falsify the specialist's conclusions using concrete attack paths, boundary cases, or alternative interpretations. Do not invoke every possible hat on every change; risk-based review is more useful than ceremonial panel size.

### E. Test design and implementation

Design the test before or alongside the fix. For important regression tests:

- Demonstrate that the test fails against the vulnerable baseline and passes against the corrected behavior.
- Assert externally meaningful state and outcomes, not only helper calls or source-code strings.
- Cover valid and invalid paths, boundaries, authorization denials, retries, duplicate delivery, and rollback.
- Use property-based, fuzz, mutation, or concurrency testing where they add meaningful detection power.
- Keep mocks faithful to the actual selected columns, schema, API contract, and error semantics.
- Add contract/integration tests at real boundaries when mocks cannot validate the relevant behavior.

After proposal approval, implement in small, reviewable increments. Do not widen the scope silently. If new work is necessary, record it and return to the proposal/debate process.

### F. Independent verification

The reviewer must inspect the actual diff and important surrounding code in a fresh context where practical. Re-run or independently reproduce critical claims. Verify:

- The defect is fixed for the intended user journey.
- Tests would have caught the original defect.
- Existing behavior and all relevant callers remain compatible.
- Security, data integrity, money, migration, and concurrency invariants hold.
- Failures are observable and do not report false success.
- Documentation and operational instructions match the implementation.

A green CI badge is necessary where configured, but it is not a complete design, security, coverage, or runtime verdict. Inspect which jobs actually ran, what they tested, and what they skipped.

## 6. Parallel work and hard sequencing

Parallelize independent information-gathering and review tasks: changed-file inventory, caller tracing, domain review, threat analysis, test-gap analysis, and staging readiness assessment can proceed concurrently when each has a clear scope and shared SHA.

Do not parallelize conflicting writes to the same files, migrations, branch, or shared database. Do not run destructive or state-mutating suites concurrently against the same test database unless isolation is proven.

The following ordering is mandatory:

1. **Baseline before claims:** identify the commit, scope, and current environment before audit conclusions.
2. **Proposal before non-trivial implementation:** debate and approve the approach under the existing protocol.
3. **Test design before declaring a fix:** define observable expected outcomes and falsifiers.
4. **Implementation before independent review:** reviewers inspect the final candidate, not an earlier revision.
5. **Blocking findings before integration approval:** unresolved critical/high findings block progression unless the human owner explicitly accepts a documented exception.
6. **Staging verification before production release:** no production approval based only on local tests or mocked integration.
7. **Human authorization before merge, production deployment, destructive data operations, or public release.**

Staging preparation may run in parallel with code audit, but candidate migrations and integration suites must wait until the target environment is confirmed isolated, backed up where appropriate, and safe for the specific test.

## 7. Test and end-user validation ladder

Use the repository's existing L0–L6 end-user validation ladder in root `AGENTS.md`. Do not collapse the layers into a single word such as "tested."

At minimum, state which of these levels were actually reached:

- Static and automated machine gates.
- Hermetic unit, contract, and E2E tests.
- Synthetic personas and realistic network/device conditions.
- Live staging smoke and integration against actual configured services.
- Canary or progressive rollout, when a production deployment exists.
- Production telemetry and recovery observations.
- Real-device and controlled beta-user validation.

For a pre-release product, staging and controlled test accounts can provide substantial integration evidence without real customers or live money. Use payment-provider test mode. A not-yet-launched product may still have important existing data or credentials; verify before assuming an environment is disposable.

Name untested layers and residual risks in every confidence statement. Do not claim "zero defects" or "100% confidence."

## 8. Release gates and Definition of Done

Keep three decisions separate:

### Gate 1 — Code verified

- Scope and exact SHA are recorded.
- Blocking findings are resolved or explicitly accepted by the human owner.
- Relevant specialist and adversarial reviews are complete.
- Automated gates actually ran and passed.
- Regression tests are meaningful and relevant callers were traced.
- Migration, security, data integrity, and rollback implications are understood.

### Gate 2 — Integration verified

- Candidate is deployed to an isolated staging environment.
- Actual API, database, authentication, storage, background-job and external-service boundaries used by the feature are exercised.
- Success, denial, retry, duplicate, partial-failure, and recovery scenarios are checked where relevant.
- Evidence records environment, commit SHA, test data assumptions, commands, outputs, and skipped checks.

### Gate 3 — Production release approved

- The human owner explicitly approves the release.
- Rollback/disablement and data recovery steps are ready and credible.
- Monitoring, alert ownership, support path, and known residual risks are documented.
- Any canary/progressive rollout and post-deployment observation required by the risk are agreed.

Passing Gate 1 does not imply Gate 2; passing Gate 2 does not automatically authorize Gate 3.

## 9. Safety boundaries

Unless the human owner explicitly authorizes the specific operation:

- Do not merge, deploy, publish, or enable public access.
- Do not reset, truncate, drop, or migrate a database that may contain valuable data.
- Do not run test suites that write orders, customers, coupons, inventory, payments, or ledgers against production.
- Do not use live payment credentials or real-money transactions for test scenarios.
- Do not paste secrets into chat, issues, PRs, logs, or committed files. Use an approved secret manager and least-privilege credentials.
- Do not claim that an external service, dashboard, or environment was verified when access was unavailable.
- Do not introduce unrelated refactors or expand the approved scope without recording and debating the change.

## 10. Required work products and durable record

For non-trivial work, the work item should link to the artifacts that apply:

- Proposal and acceptance criteria.
- Exact SHA and changed-file/dependency-closure inventory.
- Claims/evidence/falsifier register.
- Invariant and state-transition table.
- Threat model or abuse cases for security-sensitive changes.
- Specialist and adversarial review results.
- Test matrix, regression proof, and actual execution receipts.
- Consolidated defect register with severity, impact, reproduction, owner, and status.
- Migration/compatibility notes and rollback or recovery plan.
- Staging report and explicit residual-risk statement.
- Final human decision and post-release observation plan, where applicable.

GitHub is the durable system of record. Follow root `AGENTS.md` and the debate protocol for Issue #103 receipts, proposal issues, PR discussions, and ledger updates. A conclusion that exists only in a chat transcript is not an approved repository decision.

## 11. Keep the process effective, not ceremonial

The assurance process should scale with risk:

- Do not run a full multi-domain panel for a spelling correction or isolated documentation change.
- Do not add dependencies, services, abstractions, or a backend rewrite unless they solve a demonstrated problem better than the existing approach.
- Prefer the smallest change that preserves clear invariants and has a strong regression test.
- Do not repeat tests that prove the same thing while leaving a critical boundary untested.
- Do not interpret multiple agreeing AI reports as independent evidence if they share the same assumptions, source, or test blind spots.
- Stop after the existing bounded debate process and escalate genuine unresolved decisions to the human owner.

**Success means a product behavior is demonstrated with evidence, its risks are visible, and the team can explain what has not yet been verified.**
