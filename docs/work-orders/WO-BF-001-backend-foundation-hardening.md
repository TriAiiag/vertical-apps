# WO-BF-001 — Backend Foundation Hardening: CTO-grade audit and remediation programme

**Owner:** Repository owner / product authority  
**Implementation seat:** Z / Z.ai (repository author)  
**Independent verification seat:** ChatGPT (separate review; do not treat this work order as approval)  
**Priority:** P0 programme  
**Mode:** Read-only discovery first; implementation only in isolated work branches after the baseline and work packages are accepted  
**Created:** 2026-11-05  
**Base at creation:** `main` = `902d90028dc7f77e6549f8fb44e003b704d0a390`  
**No production changes authorised by this work order.**

## 0. Mission

Make the entire TriAiiag backend foundation production-grade for a multi-sided commerce and agriculture platform serving farmers, Pindudo users/partners, buyers, admins/operators, and external providers.

Think and operate as a CTO + senior principal/staff engineering organisation at a top marketplace, commerce, fintech/payments, cloud/SaaS, and reliability company. Do not copy any company's architecture blindly. Derive controls from our actual product, threat model, traffic, business invariants, data, and operational constraints.

The objective is not "zero bugs" as an unprovable promise. The objective is to reduce risk systematically, prevent known classes of failures, detect failures quickly, recover safely, and make end-user journeys correct under normal, concurrent, degraded, and adversarial conditions.

**Do not begin by coding a broad rewrite.** First establish the real current architecture and state, inventory all changed files in scope, identify dependencies and invariants, reproduce/falsify prior findings, and create a risk-ranked remediation programme. Then implement small, independently testable work packages.

## 1. Exact GitHub scope to inspect

Refresh every ref and SHA before review. The following are the known refs at work-order creation; if a ref has moved, record both the prior and current SHA and inspect the delta. Never assume the descriptions below are proof.

### PR #142 — WO-E money-truth (r234)
- PR: https://github.com/TriAiiag/vertical-apps/pull/142
- Head: `73c0036bb79a6a5f47dda67f16ffe241f1f31fc8`
- Base: `902d90028dc7f77e6549f8fb44e003b704d0a390`
- Inspect all 22 changed files and every commit/diff, not just the PR body:
  1. `.agents/evals/behavioral/tests/test_async_payout_queue.py`
  2. `.agents/evals/behavioral/tests/test_release_escrow.py`
  3. `.agents/evals/jayeon_evals.py`
  4. `.agents/evals/jayeon_evals_behavioral.py`
  5. `.github/workflows/db-drift-monitor.yml`
  6. `apps/os-gateway/src/__tests__/payout/admin-payout-review.test.ts`
  7. `apps/os-gateway/src/__tests__/payout/wo-e-money-truth.test.ts`
  8. `apps/os-gateway/src/app/api/admin/orders/[id]/mark-cod-collected/route.ts`
  9. `apps/os-gateway/src/app/api/admin/orders/[id]/undo-cod-collected/route.ts`
  10. `apps/os-gateway/src/app/api/admin/payouts/[id]/review/route.ts`
  11. `apps/os-gateway/src/app/api/cron/payout/route.ts`
  12. `apps/os-gateway/src/app/api/farmer/payout-setup/route.ts`
  13. `apps/os-gateway/supabase/migrations/20261104000000_wo_e_payout_kyc_use_time_gate.sql`
  14. `apps/os-gateway/supabase/migrations/20261104000001_wo_e_undo_cod_collection.sql`
  15. `apps/os-gateway/supabase/migrations/20261104000002_wo_e_queue_kyc_boundary.sql`
  16. `apps/os-gateway/supabase/migrations/20261104000003_wo_e_kyc_verification_workflow.sql`
  17. `docs/payout/payout-kyc-verification.md`
  18. `eval_results.json`
  19. `supabase/migrations/20261104000000_wo_e_payout_kyc_use_time_gate.sql`
  20. `supabase/migrations/20261104000001_wo_e_undo_cod_collection.sql`
  21. `supabase/migrations/20261104000002_wo_e_queue_kyc_boundary.sql`
  22. `supabase/migrations/20261104000003_wo_e_kyc_verification_workflow.sql`

### PR #143 — migration-chain repair (r241)
- PR: https://github.com/TriAiiag/vertical-apps/pull/143
- Head: `2ef406789b6b3717c84cc16e5c107ee7e2a96ed8`
- Base: `902d90028dc7f77e6549f8fb44e003b704d0a390`
- Inspect all 22 changed files, every migration's prior and resulting semantics, and both mirrored migration trees:
  1. `.agents/evals/behavioral/tests/test_family_member_rls.py`
  2. `.agents/evals/jayeon_evals_behavioral.py`
  3. `apps/os-gateway/supabase/migrations/20260812100006_support_tickets_escalation.sql`
  4. `apps/os-gateway/supabase/migrations/20260814000005_rebac_and_storage_rls.sql`
  5. `apps/os-gateway/supabase/migrations/20260817000000_security_advisor_hardening.sql`
  6. `apps/os-gateway/supabase/migrations/20260818000000_fulltext_search.sql`
  7. `apps/os-gateway/supabase/migrations/20260818100001_consolidated_indexes.sql`
  8. `apps/os-gateway/supabase/migrations/20260818100003_consolidated_rls_policies.sql`
  9. `apps/os-gateway/supabase/migrations/20260825000000_add_missing_rls.sql`
  10. `apps/os-gateway/supabase/migrations/20260825000004_hnsw_vector_index.sql`
  11. `apps/os-gateway/supabase/migrations/20260825000007_consent_log.sql`
  12. `apps/os-gateway/supabase/migrations/20260825000010_llm_usage_events.sql`
  13–22. The exact same ten migration files under `supabase/migrations/` (verify byte identity and migration-order semantics; do not assume mirror equality).

### PR #146 — review-input custody bundle
- PR: https://github.com/TriAiiag/vertical-apps/pull/146
- Head: `f4b409fd986c81fd69e7b1c1e35563166fe6f751`
- Draft, documentation-only. Inspect all 3 files:
  1. `docs/security/review-inputs/2026-11-05-farmer-context.route.candidate.ts.txt`
  2. `docs/security/review-inputs/2026-11-05-payout-setup.route.candidate.ts.txt`
  3. `docs/security/reviews/2026-11-05-ai-route-candidates-review-handoff.md`

### r181 application branch
- Branch: `fix/r181-farmer-route-mapping-and-payout-gates`
- Known head: `fe245bda3ee4816bbf2c54591b5b445b06a7ef5d`
- Compare against current main; inspect all 4 changed files and all 3 commits:
  1. `apps/os-gateway/src/__tests__/farmer/context-route.r181.test.ts`
  2. `apps/os-gateway/src/__tests__/payout/payout-setup-route.r181.test.ts`
  3. `apps/os-gateway/src/app/api/farmer/context/route.ts`
  4. `apps/os-gateway/src/app/api/farmer/payout-setup/route.ts`

### r181 workflow branch
- Branch: `docs/r181-review-workflow-hardening`
- Known head: `2897acef16dc65e2b503cb11444cbfff63908c14`
- Compare against current main; inspect all 16 changed files:
  1. `.agents/AGENTS.md`
  2. `AGENTS.md`
  3. `docs/security/reviews/2026-11-05-r180-ai-route-candidates-adjudication.md`
  4. `docs/security/reviews/2026-11-05-r181-workflow-conformance-and-hardening.md`
  5. `docs/security/reviews/pending-posts-r181/README.md`
  6. `docs/security/reviews/pending-posts-r181/i103-receipt.md`
  7. `docs/security/reviews/pending-posts-r181/pr-body-farmer-routes.md`
  8. `docs/security/reviews/pending-posts-r181/pr-body-workflow-hardening.md`
  9. `docs/security/reviews/pending-posts-r181/pr142-cron-gate-review.md`
  10. `docs/security/reviews/pending-posts-r181/pr146-adjudication-comment.md`
  11. `docs/security/reviews/pending-posts-r181/shadow-prompts/README.md`
  12. `docs/security/reviews/pending-posts-r181/shadow-prompts/SHA256SUMS`
  13. `docs/security/reviews/pending-posts-r181/shadow-prompts/r180-shadow-context.md`
  14. `docs/security/reviews/pending-posts-r181/shadow-prompts/r180-shadow-payout.md`
  15. `docs/security/reviews/pending-posts-r181/shadow-prompts/r181-shadow-patch.md`
  16. `docs/security/reviews/pending-posts-r181/shadow-prompts/r181-shadow-workflow.md`

**Inventory total:** 67 changed-file entries across these five workstreams (some mirrored migration pairs are intentionally separate entries). Report any additional commits, changed files, or newly opened PRs discovered during the refreshed inventory.

## 2. Prior findings that must be re-tested, not blindly copied

### PR #142 / payouts / KYC / COD
Reproduce or falsify each against the current exact head:
- authenticated farmer direct mutation of `farmers.payout_kyc_status` through table grants/policies;
- KYC revocation racing with payout settlement (two-session interleaving);
- empty/null/`{}` KYC evidence permitting VERIFIED;
- NULL COD rail/status comparisons failing open;
- legacy COD undo after historical backfill and orders without escrow holds;
- suspended farmers' pending/processing payouts becoming stranded or bypassing hold state;
- KYC audit history not actually append-only / deletion and service-role mutation semantics;
- overload-safe RPC replacement and complete EXECUTE ACL handling;
- payout route selects/writes encrypted columns only when schema exists and migrations are actually in the applied chain;
- Auth UUID versus `farmers.id` identity mapping;
- cron UPI activation KYC recheck, stale-value compare-and-set, affected-row/error accounting;
- DB drift monitor missing secret must produce NOT_VERIFIED/failure, not green;
- idempotency, retry, duplicate webhook, partial refund, COD, escrow and settlement ledger invariants.

### PR #143 / migration / RLS / multi-tenancy
Reproduce or falsify:
- trusted farmer-owner mapping and protection of `farmers.user_id`;
- family member forged-membership attacks;
- orders farmer relationship is actually populated by checkout and supports multi-farmer orders;
- `orders(farmer_id)` and other owner-policy indexes;
- family-member FK delete-action parity on clean install vs upgrade;
- restored canonical FKs after text→UUID conversion;
- policy cleanup replay does not remove canonical policies;
- `llm_usage_events` empty-check/drop concurrency window;
- per-user LLM monthly quota concurrent overspend;
- scan_reviews owner relationship and ID-space path;
- broad PUBLIC storage policy semantics (especially FOR ALL vs read-only);
- processed webhook dedupe key compatibility;
- generated full-text search columns/indexes;
- every migration fresh install, upgrade from supported snapshots, replay, partial-failure recovery and rollback/forward-repair behavior;
- byte equality of mirrored migration trees AND semantic alignment with both runtime apps.

### r181 application
Reproduce or falsify:
- Context route's hardcoded farm name/location or other fabricated farmer data;
- Context route caller authentication contract (frontend currently may call without Bearer token);
- true 7-day orders window, metric definitions, status filters, pagination/row limits, partial refunds and zero-vs-error distinction;
- payout configuration-time KYC gate conflict with PR #142's use-time KYC policy; settle the product/security decision explicitly;
- GET masking, including short legacy bank-account values; no raw number or ciphertext envelope returned;
- no plaintext bank writes; encrypted columns and key rotation/migration path actually exist before route relies on them;
- alerts are emitted only after commit and are not lost on process crash (transactional outbox if required);
- farmer cannot set KYC verification status by request, DB write, RPC, or alternate route;
- real frontend-to-route integration, not only a mocked auth wrapper;
- error responses do not leak PII or secrets.

### PR #146 custody and review process
- Recompute SHA-256 for each source artifact from original bytes and committed bytes.
- Clearly distinguish verbatim source, normalized copy, and derivative.
- Do not claim a comment was posted when it is only in a paste-ready file.
- Keep review-input artifacts non-executable and do not mistake them for active code.

### Workflow / multi-agent method conformance
- Verify every claimed role, agent, shadow, prompt hash, model/runtime, run ID, timestamp, token count and output against actual receipts.
- Distinguish real independent agent processes from chair-led role simulations. Never report a simulated role as an independent agent.
- A prompt archive proves the prompt artifact exists; it does not prove the agent ran or that its output is authentic.
- Verify each gate is wired into CI and blocks merge; documentation-only rules are not enforcement.
- Re-test route liveness, red-leg behavior tests, evidence binding to exact SHA, skipped/missing check handling, permissions and secret handling.
- Correct stale claims about CI outage using current GitHub check-run evidence.
- A1–A11 claims must be mapped to concrete enforcement/tests/evidence or marked aspirational/incomplete.

## 3. Required expert seats — invoke based on touched surface

Use a senior principal/staff-level review panel. Do not force every seat onto every tiny change; route experts from the change manifest. For the current 67-file scope, at minimum cover:

1. CTO / principal architect — system boundaries, target architecture, failure containment, trade-offs.
2. Commerce/marketplace platform architect — buyer, farmer, Pindudo/partner, admin, seller and multi-sided workflows.
3. Backend/API principal engineer — contracts, validation, idempotency, pagination, retries, versioning, compatibility.
4. PostgreSQL/Supabase principal DBA — schema, constraints, locks, transactions, query plans, replication, migration safety.
5. IAM/application security architect — Auth, JWT, RLS, BOLA/IDOR, grants, role inheritance, service-role boundaries.
6. Payments/ledger/escrow specialist — double-entry or equivalent ledger invariants, COD, refunds, partial refunds, settlement, reconciliation, idempotency.
7. KYC/privacy/compliance specialist — evidence, consent, retention, deletion, minimisation, access and auditability.
8. Data integrity/domain model specialist — identity spaces, FK graph, state machines, tenant ownership, event consistency.
9. SRE/reliability architect — SLOs/SLIs, error budgets, alerting, incident response, retries, graceful degradation, capacity and recovery.
10. DevOps/platform/supply-chain specialist — CI, branch rules, secrets, dependency pinning, artifact provenance, environment parity.
11. QA/test architect — contract, integration, property-based, mutation, concurrency, state-machine, regression, E2E and chaos tests.
12. Frontend/backend integration specialist — session propagation, API consumer compatibility, user-visible errors and loading/empty states.
13. Observability specialist — structured logs, trace correlation, metrics, redaction, audit events and dashboards.
14. Agriculture/farmer workflow domain expert — farmer onboarding, harvest/inventory, availability, fulfilment, payout and low-connectivity realities.
15. Buyer/Pindudo/partner journey specialist — discovery, ordering, payments, cancellation, delivery, returns/refunds and support.
16. Adversarial red-team specialist — attacker stories, cross-tenant abuse, race conditions, replay, privilege escalation and business-logic abuse.
17. Release/production DBA — rollout, rollback/forward-fix, migration lock time, backups and disaster recovery.

For each critical expert conclusion, assign an adversarial shadow reviewer where available. Shadows must be given the exact SHA, scope and falsification objective. They must try to break the claim with concrete counterexamples, not merely restate it.

## 4. Multi-agent methodology: evidence, not theatre

Use the following workflow where actual tools support it:
- Step-back: define the business invariant and system boundary before proposing code.
- ReAct/tool-grounded investigation: inspect source, schema, migrations, callers, CI, logs and test output; every factual claim needs an artifact.
- ToT/GoT: explore materially different solution paths and record a concise decision graph with rejected alternatives and reasons.
- PAL/PoT: use executable SQL/TypeScript/Python checks for claims that can be tested.
- Self-consistency: compare independent solutions and tests; do not count repeated samples from the same model as independent reviewers.
- SAT: assign specialised seats dynamically, each with a bounded task, explicit dependencies, evidence packet and adversarial counterpart.
- Debate/adjudication: author claims → shadow attacks → chair adjudicates → repair → re-test → independent verification.
- Chess-move strategy: for each P0/P1 issue, enumerate attacker move, defender move, counter-move, failure state and final invariant.
- Record consensus AND dissent. A majority vote never overrides a demonstrated security or money invariant violation.

**Do not expose private chain-of-thought.** Produce concise, inspectable artifacts instead: assumptions, decision tables, attack traces, evidence references, tests, alternatives, confidence, dissent and final rationale.

If real independent subagents cannot be spawned, mark the seat as simulated/desk review and do not claim SAT execution. For every real agent run, record agent/run ID, model/provider/version, prompt digest, exact input SHA, start/end time, tool use, output artifact and token/cost metadata if actually available. Never invent token counts or identities.

## 5. CTO-grade target backend foundation

Create an architecture baseline and threat model covering:

### Identity, tenancy and authorisation
- Canonical identity graph: auth user ↔ farmer/customer/partner/admin profiles; no ambiguous UUID namespaces.
- Explicit tenant ownership and trusted membership relationships.
- Default-deny grants, RLS on all exposed tables, no broad PUBLIC policies by accident.
- Service-role and SECURITY DEFINER boundaries, fixed search_path, least privilege, EXECUTE ACLs.
- Object-level authorisation on every read/write, including storage and background jobs.

### Commerce and money correctness
- Explicit order, payment, COD, refund, escrow, payout, KYC and settlement state machines.
- Monetary values in integer minor units; ledger/reconciliation invariants and immutable financial event history.
- Idempotency keys and replay-safe webhook/job processing.
- Atomic state transitions, locking/serialization, outbox/inbox patterns as appropriate.
- Partial refunds, cancellation, chargebacks/disputes, duplicate events, stale queues and manual recovery.
- No money movement from unverified or suspended identities; enforce at the actual money boundary.

### Data and migrations
- One canonical migration source or a rigorously enforced mirrored-source rule.
- Fresh install + supported upgrade snapshots + replay + failure recovery tests.
- Schema contract checks between route queries/writes and live/migration-defined columns.
- Constraints, indexes, FK delete semantics, generated columns, data backfills and drift controls.
- No destructive migration based solely on a stale zero-row check; concurrency-safe locks/quiescence.

### API/runtime resilience
- Typed request/response schemas and stable error contracts.
- Timeouts, bounded retries with jitter, circuit breakers where appropriate, rate limits, backpressure.
- No retry of non-idempotent actions without idempotency guarantees.
- Pagination, query budgets, N+1 avoidance, connection-pool limits, cache correctness.
- Graceful degradation with truthful states; never turn query failure into fake zero/empty data.

### Reliability/operations
- Define realistic SLOs for critical journeys (sign-in, browse, checkout, payment confirmation, order status, farmer inventory, payout status, support).
- SLIs, error budgets, actionable alerts and runbooks.
- Structured logs, trace IDs, metrics, redaction and audit trail.
- Backups, restore tests, RPO/RTO targets, incident severity and rollback/forward-fix procedures.
- Queue/cron health, stuck-job detection, dead-letter/replay process and reconciliation.

### User journey assurance
Test complete workflows for farmer, buyer, Pindudo/partner, admin and support personas across happy path, validation failure, network interruption, duplicate submit, stale session, concurrent updates, cancellation, refund, delayed payment provider, and recovery after downtime.

## 6. Verification matrix — do not accept only unit tests

For each affected domain, select appropriate checks:
- Static/type/lint and dependency/security scanning.
- Unit + contract tests with realistic SDK return shapes.
- Integration tests against PostgreSQL/Supabase-compatible environment.
- Fresh-install and upgrade migration rehearsal.
- RLS positive and negative tests using real distinct identities.
- Authenticated PostgREST denial tests for protected fields.
- Two-session concurrency tests for KYC revocation/settlement, COD transitions, quotas, idempotency and stale cron updates.
- Property/state-machine tests for money and order invariants.
- Mutation testing for critical guards (prove tests fail when the guard is removed).
- End-to-end user journeys across all personas.
- Fault injection: DB timeout, provider timeout, duplicate webhook, partial failure, worker crash, expired token, missing secret, rate limiting and queue backlog.
- Performance/load tests for critical reads/writes and connection pools.
- Backup restore and recovery rehearsal.
- CI check-run verification on the exact head SHA; skipped/missing checks must be reported separately from PASS.

Never report PASS based only on a test name, PR body, screenshot, or AI summary. Capture command, environment/version, exact SHA, exit code, relevant output and artifacts.

## 7. Work execution and safety rules

### Phase 0 — inventory and baseline (read-only)
1. Refresh main, PR and branch heads.
2. Read every changed file and full diff listed in Section 1.
3. Build a dependency graph: PR #143 migration chain ↔ PR #142 money routes/RPCs ↔ r181 farmer routes ↔ PR #146 candidate custody.
4. Identify same-file conflicts and policy contradictions before proposing merge order.
5. Inspect current CI workflow definitions, branch protection/rulesets, permissions and check requirements.
6. Produce an architecture map, data-flow map, threat model, state-machine map, current-SLO gap list and risk register.
7. Reproduce/falsify every prior finding in Section 2.

### Phase 1 — adjudicated remediation plan
For every finding record:
- ID, severity, affected journey, invariant, exploit/failure scenario;
- exact SHA/path/line and evidence;
- reproducibility status (CONFIRMED / FALSIFIED / UNVERIFIED);
- customer/business impact and blast radius;
- proposed repair and alternatives;
- migration/rollout/rollback plan;
- test(s) that fail before and pass after;
- owner/dependency and acceptance criteria.

Split into small work orders; identify prerequisites. Do not mix unrelated migration, security and UI work in a giant PR.

### Phase 2 — implementation (only after Phase 0/1 artifacts)
- Use a new isolated branch per bounded work package.
- Regression-first: write a failing test before changing code.
- Keep migrations additive/backward-compatible where feasible; destructive steps require a staged plan.
- Do not change production Supabase, data, secrets, DNS, billing, or deployment settings.
- Never push credentials or real personal/financial data.
- Do not merge, deploy, or apply production migrations. Owner approval is required.
- Each commit must have a concise purpose and test evidence.

### Phase 3 — independent verification
- Reviewer must fetch the exact resulting SHA independently.
- Run the relevant test matrix again, including adversarial negative cases.
- Re-review the diff after fixes; a passing test does not automatically resolve a design flaw.
- Reopen any finding whose evidence is stale because the head SHA changed.

## 8. Required deliverables

Create these artifacts in a dedicated work branch (do not overwrite existing history):
1. `docs/architecture/backend-current-state-2026-11.md` — verified current architecture and data flows.
2. `docs/security/backend-threat-model-2026-11.md` — assets, trust boundaries, attacker paths, controls.
3. `docs/architecture/backend-invariants-and-state-machines.md` — order/payment/COD/escrow/refund/payout/KYC/identity invariants.
4. `docs/reviews/backend-foundation-findings-2026-11-05.md` — evidence-backed findings and dispositions.
5. `docs/architecture/backend-target-state-and-slos.md` — target architecture, SLOs/SLIs, RPO/RTO and operational controls.
6. `docs/work-orders/backend-foundation-remediation-roadmap.md` — sequenced small work orders with dependencies and acceptance criteria.
7. `docs/agent-governance/backend-review-execution-receipt.md` — actual seats/agents, prompts/hashes, exact SHAs, test commands/results, dissent, unverified claims and limitations.

Do not fabricate any artifact contents. If a source, environment, tool, independent agent or live schema is unavailable, explicitly mark it UNVERIFIED and state what evidence is needed.

## 9. Completion gates

This programme is not complete merely because documentation exists. Do not call the backend "rock solid", "production-ready", or "all situations covered" until:
- all P0/P1 findings are closed with independent evidence;
- money, identity and tenant invariants are enforced at database and application boundaries;
- migrations pass clean-install, upgrade, replay and recovery rehearsals;
- critical user journeys pass integration/E2E and fault-injection tests;
- SLOs, alerts, runbooks, backups and restore tests are operational;
- required CI gates are enforced for private-repo constraints or an explicit compensating control is approved;
- all skipped/unverified checks are visible;
- a human owner accepts residual risks and authorises release.

## 10. First response expected from Z

Before coding, return:
1. refreshed SHA inventory and all changed-file counts;
2. list of every file actually read (with SHA);
3. dependency/conflict graph;
4. top P0/P1/P2 findings with evidence and confidence;
5. which previous findings were confirmed, falsified or remain unverified;
6. which real independent agents/subagents ran versus simulated seats;
7. test commands actually executed and raw/linked result artifacts;
8. proposed bounded work-order sequence and estimated risks;
9. explicit list of actions not taken (production, merges, migrations, secrets).

Then begin only the read-only Phase 0/1 work and commit the artifacts on this dedicated branch. Do not merge. Do not ask for permission to inspect repository files or run safe local tests; ask before any production-impacting or irreversible action.
