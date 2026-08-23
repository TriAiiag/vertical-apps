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
- [x] Phase 2: Generate 7 domain-specific canonical migrations under `supabase/migrations/` (100-200 lines each)
- [x] Phase 3: Single migration directory unification (all migrations centralized under root `supabase/migrations/`)
- [x] Phase 4: Archive legacy manual scripts (`scripts/sql/archived/README.md`) and sweep codebase references
- [x] Phase 5: Run full idempotency & verification matrix (Evals 71/71, SCA v2, TS compile 0 errors)




