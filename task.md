# Jayeon OS Task Tracking

## Sprint K Remediation Tasks (COMPLETED)
- [x] T1: Fix P0 IDOR in products/create route handler (verified session farmer_id binding)
- [x] T2: Clean up geo-cache route syntax and import errors
- [x] T3: Refactor OrdersTab to use fetchWithRetry and stateful cancellation feedback
- [x] T4: Refactor Native AuthScreen to use fetchWithRetry and accessibility attributes
- [x] T5: Make jayeon_evals.py OS-agnostic with dynamic relative paths
- [x] T6: Synchronize package-lock.json and align CI workflows with Node 20
- [x] T7: Add ADR-0001 and ADR-0002 for technical debt and graduation-rule gate satisfaction
- [x] T8: Unify `family_members` schema into canonical timestamped migration and remove duplicate `58.0`
- [x] T9: Pass all 5 GitHub Actions CI checks on PR #7

## Sprint L & M Security & Dependabot Tasks (COMPLETED)
- [x] PR #8: IDOR session binding, NaN guard, OTP rate-limiting, EXIF GPS extraction (`f6cb9d8`)
- [x] PR #9: Distributed Upstash Redis cron locks, ledger assertions, 71 behavioral evals (`a4dd4d0`)
- [x] PR #10: Sentry error monitoring & OpenTelemetry route telemetry across 10 routes (`72a9ece`)
- [x] PR #11: react-i18next localized bundles (Telugu/Tamil/Hindi), TCS tax compliance, Trust Signals (`0185726`)
- [x] PR #12: Global Sentry hydration boundary (global-error.tsx), payout mutex cron, DB indexes, ReBAC RLS (`7056869`)
- [x] PR #13: 42 Dependabot CVEs Remediated via package overrides (axios, postcss, sharp, tar, dompurify, etc.) (`62195d0`)

## Sprint N Tasks (COMPLETED)
- [x] Task 1: Create `useConnectionQuality.ts` hook with Capacitor network listener, cancellation cleanup, WebKit ping fallback, and appState battery pause
- [x] Task 2: Update `i18n/index.ts` with neutral `en-IN` fallback language contract, `te` active language, and shell-only hardcoded keys
- [x] Task 3: Wire `useTranslation` into Native screens (`HomeScreen`, `DiagnosticHUD`, `FarmToolsScreen`, `PaymentSetupScreen`) with `role="status"` a11y banners
- [x] Task 4: Implement 2G offline queue batching (chunks of 5) and exponential backoff in `useNetworkSync.ts`
- [x] Task 5: Implement deterministic `.order('created_at', { ascending: false }).limit(24)` cursor pagination in `store/page.tsx`
- [x] Task 6: Implement `/api/cron/payout-reconciliation` with `requireCronSecret`, `withCronLock`, and `idempotency_key`
- [x] Task 7: Run all 6 machine ground-truth oracles (TS, Jest, Evals 71/71, Audit)

## Sprint N+ — SCA/SAST Infrastructure & Adversarial Review Fixes
- [x] Task 8: Create `sca_v2.py` — professional Semgrep-based SAST scanner with native fallback engine
- [x] Task 9: Create `.semgrep/jayeon-rules.yaml` — custom AST rules for SEC, A11Y, RESILIENCE domains
- [x] Task 10: Fix HIGH — Remove `withCronLock` from native scanner auth check (mutex ≠ authentication)
- [x] Task 11: Fix MEDIUM — Tighten a11y rule exclusions (remove CSS class-based bypasses, keep only `role=|aria-label=|aria-hidden`)
- [x] Task 12: Verify all fixes pass oracles (TS compile, Semgrep re-scan, 71/71 evals)

## Sprint O — Group A Architectural & Security Fixes (PR #17)
- [x] Task 1: OTP Verify Idempotency & Schema alignment (`apps/os-gateway/src/app/api/auth/otp/verify/route.ts`)
- [x] Task 2: Products Create IDOR & Schema cleanup (`apps/os-gateway/src/app/api/products/create/route.ts`)
- [x] Task 3: CORS Hardening against dev origins in prod (`apps/os-gateway/src/app/api/upload/route.ts`)
- [x] Task 4: Atomic Inventory Stock Guard (`apps/os-gateway/scripts/sql/21.0_atomic_checkout_transaction.sql` and migration tracking)
- [x] Task 5: Verify tracked migrations for `wallet_ledgers` and `search_vector` column
- [x] Task 6: Run machine ground-truth oracles (Evals 71/71, SCA v2, TS compile 0 errors)
- [x] PR #17: Opened on GitHub (`feat/group-a-fixes` -> `main`) with complete migration risk assessment and oracle logs

## Category 1 — Canonical Database Migration Consolidation (PR #18)
- [x] Phase 0: Baseline capture, backup validation & diff framework
- [x] Phase 1: 63-file inventory decision matrix, duplicate resolution log, dependency DAG, drift report (`docs/consolidation/`)
## Phase 3 — P0 Security Hardening & Red-Team Verification (PR #22)
- [x] S-1: Admin Auth Backdoor Removed & Cryptographically Signed Session (`admin/auth/route.ts`)
- [x] S-3: Admin Session Format Alignment (`admin:${timestamp}`)
- [x] S-5: Phone Number Ownership Verification & IDOR Guard (`onboard/route.ts`)
- [x] A-1: Multi-Sig Voice Biometrics HTTPS & Host Allowlist Validation (`multi-sig-auth.ts`)
- [x] A-2: Anthropic Proxy Model Allowlist & Audit Logging (`anthropic-proxy/route.ts`)
- [x] M-1: Android Release ProGuard Shrinking & Minification (`build.gradle`, `proguard-rules.pro`)
- [x] M-4: Native App Protected Route Bearer Token Wiring (`useArbiterClient.ts`, `useProduceListing.ts`)
- [x] L-6: Section 206C(1H) TCS Payout Cron & Database Migration (`20260823000000_payouts_and_tax_compliance.sql`)
- [x] C-2 / S-12: Atomic Quantity & Discount Signatures in `process_checkout`
- [x] O-7: Razorpay Webhook Idempotency & Database Error Differentiation (`orders/webhook/route.ts`)
- [x] 81/81 Behavioral Evals PASS (100.0%) & 0 SCA Findings

## Behavioral Eval Framework & Schema Drift Remediation (PR #23)
- [x] Audited external behavioral submissions (`BEHAVIORAL-EVAL-FRAMEWORK.zip` vs `behavioral-eval-cleaned.zip`)
- [x] Fixed DRIFT-1: `process_checkout` 13-parameter multi-item RPC contract with scalar UUID return
- [x] Fixed DRIFT-2: `checkout_idempotency.response_body` column name alignment with `OrderPersister`
- [x] Fixed DRIFT-3: Removed phantom column references in consolidated RPC
- [x] Applied canonical migration `20260824000000_fix_process_checkout_contract_and_idempotency_columns.sql`
- [x] Integrated 7 falsifiable runtime behavioral evals into `.agents/evals/behavioral/`
- [x] Added GitHub Actions workflow `.github/workflows/behavioral-evals.yml` with Postgres service container
- [x] Machine Ground Truth: 88/88 Evals PASS (100.0%), 0 SCA Findings, 31/31 Jest Suites PASS, TS Compile Clean

## Batch 3 — P0 Financial Integrity, Telugu Agri-Commerce & Security Hardening (COMPLETED)
- [x] G-T (P0 Financial Integrity): Fixed `settle_payout_tcs` to handle `p_tcs_amount = 0` for smallholder farmers without raising replay exception; enforced dynamic catalog introspection (prevent 42725), mathematical conservation assertions, and privilege inheritance (`20261014010000_fix_settle_payout_tcs_zero_amount.sql`)
- [x] G-C (Telugu Agri-Commerce): Implemented bidirectional Indic produce lexicon in `@jayeone/shared-logic` (`produce-lexicon.ts`), updated `crop-categories.ts`, enhanced `/api/public/products/route.ts` with multi-term query expansion and `name_telugu` projection, added client-side bilingual filtering in `product-grid.tsx` and Telugu name display in `compact-product-card.tsx`
- [x] G-C (UI Strings): Sanitized `TODO-Telugu` / `TODO` placeholder strings in `/api/ui-strings/route.ts` to prevent internal developer notes reaching end users
- [x] G-C (Catalog Backfill): Backfilled `name_telugu` for core produce and updated full-text search vector trigger (`20261014030000_backfill_produce_name_telugu.sql`)
- [x] G-S (Security SRE): Hardened `cron_get_lane` with `search_path = ''`, slug regex validation, and strict 17-route allowlist (`20261014020000_harden_cron_get_lane.sql`)
- [x] Machine Ground Truth: 102/102 Master Evals PASS (100.0%), `tsc --noEmit` 0 errors across all 3 apps (`os-gateway`, `JayeoneOS-Native`, `JayeoneOS-Customer`), `npm run build` in `shared-logic` clean

## W-Batch — Search Full-Text Consolidation, RPC Type Cast & R-BIO Verification (COMPLETED)
- [x] Directive W-0: Topology patch for `20261014030000_backfill_produce_name_telugu.sql` replacing broken trigger/UPDATE with STORED generated column indexing `name`, `name_telugu`, `description`, `category` (fixing Postgres 428C9).
- [x] Directive W-1: Forward migration `20261016000000_fix_search_products_v2_type_cast.sql` casting `purity_score::numeric` and `available_quantity::numeric` (fixing Postgres 42804), adding deterministic `ORDER BY p.created_at DESC, p.id DESC` tiebreaker, and revoking/granting service_role privileges.
- [x] Directive R-BIO: Full behavioral test harness in Jest (`apps/os-gateway/src/__tests__/search/search-behavioral.test.ts`) covering Indic tokenizer, bidirectional produce expansion, Telugu resolution, and bilingual anchors (15/15 tests PASS).
- [x] Machine Ground Truth: 105/105 Evals PASS (100.0%), `tsc --noEmit` clean across 3 apps, 0 SCA findings.

## Directive W1-Core — Native PostgreSQL GIN FTS Consolidation, Keyset Pagination & C8 Automated Gate (COMPLETED)
- [x] Forward Migration `20261017000000_w1_core_fts_consolidation.sql`: Consolidated product search on PostgreSQL GIN `search_vector @@ websearch_to_tsquery('simple', ...)` with `ts_rank` scoring, deterministic keyset pagination `(p.created_at, p.id) < (p_cursor_created_at, p_cursor_id)`, and `search_path = ''` hardening.
- [x] Dead Search Code Purge: Dropped legacy `search_products_hybrid()`, obsolete `update_products_search_vector()`, trigger `trg_products_search_vector`, and dangling `fts_vector` column.
- [x] Privilege Hygiene (Finding F-4): Executed dynamic loop revoking all execution privileges on `public.purge_old_cron_runs` from `PUBLIC, anon, authenticated` and granting strictly to `service_role`.
- [x] Gateway Keyset Handshake: Updated `apps/os-gateway/src/app/api/public/products/route.ts` to consume keyset parameters `cursor_created_at` and `cursor_id`, wire `nextCursor` into client response, and add `id DESC` tiebreaker to fallback query.
- [x] Binding Item C8 (Executing Behavioral Gate): Modified `eval_w_batch_rbio_behavioral_search_test_harness()` in `jayeon_evals.py` to execute live Jest runner on `search-behavioral.test.ts` via subprocess (verified 15/15 PASS).
- [x] Binding Item C7 (Eval Stamp Disclosure): Added execution timestamp, disclosure metadata, and parent commit SHA tracking to `eval_results.json`.
- [x] Machine Ground Truth: 106/106 Master Evals PASS (100.0%), `tsc --noEmit` 0 errors across 3 apps, 0 SCA findings.

## Directive W1-Core r163 Remediation — SQL Syntax De-Qualification, Keyset/Search Bifurcation, POSIX C8 Portability & Executed-SQL Merge Gate (COMPLETED)
- [x] Finding F-1 (PostgreSQL Grammar Remediation): De-qualified ANSI SQL grammar keywords (`least`, `greatest`, `coalesce`, `trim`), replaced illegal `pg_catalog.position` with `pg_catalog.strpos(trim(t), ' ') > 0`, and fixed float cast to `0.0::float4` in `20261017000000_w1_core_fts_consolidation.sql` (root & mirror).
- [x] Finding F-2 (Keyset / Relevance Pagination Bifurcation): Bifurcated search vs browse pagination; strictly applied keyset tuple cursor `(p.created_at, p.id) < (cursor_time, cursor_id)` when `NOT v_has_search` with `p.created_at IS NOT NULL` guard; preserved pure relevance ranking and offset pagination in search mode to eliminate 66.7% row loss.
- [x] Finding F-2 (Route 400 Validation): Hardened `apps/os-gateway/src/app/api/public/products/route.ts` to validate ISO-8601 cursor timestamps and UUIDs returning 400 Bad Request on malformed inputs, require both or neither cursor parameters, and emit `nextCursor` strictly in browse mode.
- [x] Finding F-4 (C8 POSIX Portability): Updated `eval_w_batch_rbio_behavioral_search_test_harness` in `jayeon_evals.py` to use platform-aware execution (`shell=False` with resolved `npm` on POSIX, string command on Windows).
- [x] Executed-SQL Merge Gate: Integrated `pglast` libpg_query C-parser into `jayeon_evals.py` to parse all SQL statements and assert complete absence of forbidden pseudo-catalog constructs.
- [x] Machine Ground Truth: 106/106 Master Evals PASS (100.0%), `tsc --noEmit` 0 errors across 3 apps, 0 SCA findings, 45/45 security/HMAC tests PASS.


