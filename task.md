# Jayeon OS Task Tracking

## Product traceability — WO-UX-001 / #201 (OPEN)

- [ ] Review and accept [Product traceability register](docs/product/PRODUCT-TRACEABILITY.md): 121 preserved feature IDs, QA-001–QA-014, seven P0 contract overlays; PD-01–PD-12 and E01–E20 baseline cross-reference. Source-based partial evidence; runtime NOT-RUN.
- [ ] Reconcile exact P0 contracts, existing test IDs and pending PR deltas; preserve existing #103 and #152 gates. No duplicate implementation.
- [ ] Obtain applicable independent review and Owner product decisions before connected prototype implementation.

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



## W1 r165 Hardening — Chair Z r164 Directive Stack (COMPLETED)
- [x] D1 (F-C1 Storefront Cursor Contract): Wired `product-grid.tsx` to the keyset contract — browse mode advances `?cursor_created_at=&cursor_id=` (URLSearchParams-encoded), search mode advances offset page; id-dedupe on append (`appendDeduped`); SSR `.limit(24)` → `.limit(16)` + `.order('id', {ascending:false})` tiebreaker in `store/page.tsx` (kills the arithmetic-provable 8-duplicate Load More bug); zero-new-rows browse guard stops Load More when the fallback regurgitates the anchor page.
- [x] D2 (F-C3 Timestamp Canonicalization): `new Date(x).toISOString()` binding after validation in the products route — kills the V8-vs-PG 22007 divergence class (`2026-02-30`), the `+05:30`-encoding 400s, and the log-echo vector. UUID version nibble widened to `[0-9a-f]` (UUIDv7-ready).
- [x] D3 (Pagination Ceilings): Route `page <= 500` (422 beyond) + SQL `v_effective_offset := least(greatest(coalesce(p_offset,0),0), 10000)` in `search_products_v2` (migration re-pinned SHA `D10CC1F0…77B5D3`, mirrors byte-identical).
- [x] D4 (F-A6 Phantom Cache Killed): Removed the inert route-segment revalidate export; `export const dynamic = 'force-dynamic'` (honest self-declaration) + real `Cache-Control: public, s-maxage=60, stale-while-revalidate=120` (browse) / `s-maxage=30` (search) + Upstash sliding-window rate limit 60 req/min/IP via the existing battle-tested `checkRateLimitDetailed` primitive (429 + `Retry-After`, `no-store` on errors).
- [x] D5 (F-A3 created_at Hardening): Migration `20261017000001_products_created_at_not_null.sql` — apply-time NULL audit (RAISE WARNING with count), backfill `created_at = now()`, `SET NOT NULL`, pinned DEFAULT; mirrored byte-identical.
- [x] D6 (SQL Parse+Bind Gate): `.agents/evals/w1_sql_parse_bind_gate.py` replaces the misnamed merge gate — (1) pglast parse 13/13, (2a) structural AST allowlist policy over `parse_sql_json` (FuncCall/TypeName/RangeVar; caught 5 implicitly-normalized type qualifications a text census misses), (2b) body-scan for dollar-quoted internals, (3) LIVE BIND on real PostgreSQL (`check_function_bodies=on`, fixture schema, 3-mode execution: browse 16/14, keyset-excludes-anchor, search 10/9, offset ceiling clamps at 1e9, anon denied, rollback isolation proof), (4) regression fixtures (archived r162-defective SQL + synthetic `pg_catalog.trim` probe) both correctly REJECTED with an allowlisted control correctly accepted. First execution of `search_products_v2` against live PG in the Antigravity evidence chain (closes the F-A5 indictment; the gate also caught and forced repair of a cursor-anchoring bug in its own probe).
- [x] D7 (Eval Manifest Control): `eval_results.json` now embeds a 71-entry `{path, sha256}` manifest (both migration mirrors, route/grid/store/webhook files, gate script, eval script self-hash, task.md, the 59 jest-matched suites incl. voice-command, plus the behavioral/verification scripts) + git HEAD + working-tree dirty flag.
- [x] D8 (Verbatim-Evidence Rule): `jayeon_evals.py` prints its own SHA-256 at startup; `.agents/evals/verify_r165_receipt.py` captures exact argv + cwd + exit code + byte-verbatim first/last stdout lines for every run claim.
- [x] D9 (Full-Suite Jest): `npx jest --runInBand` — 59/59 suites, 541 passed / 1 pre-existing skip / 0 failed (48s), including `payment-verify-hardened.test.ts` (6 tests with zero r163 execution evidence) and 7 new D11 webhook tests. Surfaced and repaired two latent pre-existing defects: chaos `s1` envelopes lacked `created_at` (now fresh-stamped) and the architecture-gates duplicate-table scanner parsed comments (phantom table "if") and flagged idempotent `IF NOT EXISTS` re-provisioning — repaired with comment-stripping + idempotent-class carve-out.
- [x] D10 (CI Restoration): `.github/workflows/w1-gate.yml` — four Linux jobs on PRs to main: J1 typecheck (5 packages), J2 sql-static (pglast + AST policy, static-only mode), J3 jest-full (jest-junit artifacts, devDep added), J4 sql-live-bind (postgres:17 service container via `W1_GATE_DATABASE_URL`). Owner action reduced to: enable Actions (+ optional branch protection). Restoration, not greenfield.
- [x] D11 (HMAC Ops Closures): Webhook route — 48h event-age freshness window (410 stale, 400 missing/invalid/future-dated beyond 5min skew, fail-closed, pre-claim), dual-secret rotation (`RAZORPAY_WEBHOOK_SECRET_PREVIOUS`, constant-time both, rotation-drain observability warn), explicit fallthrough logging for unhandled event types (R-4). 7 new tests: stale-410, future-400, missing-ts-400, fresh-accepted, previous-secret-accepted, neither-secret-403, unhandled-logged. Staging-mode Razorpay E2E receipt remains Owner-held (dashboard access).
- [x] Advisory (search_analytics): Migration `20261017000002_search_analytics.sql` (no PII: no ip/user/session; RLS on, zero policies, service_role only) + fire-and-forget insert in the products route (first-page searches only, Promise.resolve-wrapped, non-fatal on failure). Stage-3 ranking can now accumulate history.
- [x] Seat E Evidence Hygiene: 9 duplicate retroactive eval registrations removed; 129 mojibake sequences repaired in `jayeon_evals.py`.
- [x] Machine Ground Truth: 98/98 Master Evals PASS (100.0%), SQL Parse+Bind Gate all 5 stages PASS (live PG), 59/59 jest suites 541 passed, `tsc --noEmit` 0 errors across all 5 compile probes, manifest 71/71 pinned.

## W1 r165 Multi-Agent Adversarial Review Panel (5 seats, pre-handoff)
- [x] Panel protocol: five independent seats (A: PostgreSQL internals; B: AppSec red team; C: Next.js/React architecture; D: CI/DevOps; E: evidence-chain audit), each mandated step-back + CoT + tree-of-thoughts + self-consistency reasoning; read-only; consensus SHIP-WITH-FIXES, zero KILL findings.
- [x] Seat A (PostgreSQL): F1 RangeVar policy checked `catalogname` not `schemaname` — FIXED (policy now fires structurally on pg_catalog-qualified relations). F7 offset-ceiling live assertion was non-discriminating at 30 rows — claim downgraded to no-error proof (substring pin is the clamp-value enforcement). F11 SET LOCAL ROLE hoisted out of the anon-deny try. Deferred as advisories: fixture-vs-chain parity (purity_score exists only in phase scripts), p_terms cardinality bound (internal-misuse class), NOT NULL/CREATE INDEX concurrent patterns at scale, search_analytics retention+FORCE RLS.
- [x] Seat B (AppSec): all attack branches refuted except two one-liners — FIXED: F1 rate-limiter identity now uses the repo's hardened `getClientIP` (req.ip → cf-connecting-ip → x-real-ip; never blindly-parsed x-forwarded-for); F2 search_analytics.query_text stored sanitized (markup/quotes/bidi/zero-width stripped). Tokenizer allowlist confirmed as the injection killer for the fallback `.or()` path; webhook freshness/dual-secret survived all replay and side-channel branches.
- [x] Seat C (React): MAJOR-1 silent 429/5xx swallow in page-0 fetch — FIXED (res.ok check, consistent with loadMore); MAJOR-2 unabortable/unvalidated loadMore — FIXED (filterEpochRef epoch guard discards stale responses, no ref clobbering); MINOR-4 keystroke fetching — FIXED (300ms debounce, also stops partial-query analytics pollution). Deferred: stale-frame flash on filter change (MINOR-3), retry-during-loadMore UX (MINOR-5), microsecond cursor truncation (MINOR-6), hydration CLS nit.
- [x] Seat D (CI): B1 J1 typecheck was a green lie for the two Vite solution configs — FIXED (`tsc -b --noEmit` follows project references); M2 trigger path gaps — FIXED (shared-logic/triaiiag-web/simu/root package files added, dead packages/** removed, push trigger added); M4 `.w1_gate_pgdata/` untracked risk — FIXED (.gitignore); M5 uv deps range-pinned; N7 pipx removed; M3 honest budget note in header (sibling workflows re-activate; ~35-55 min/PR total).
- [x] Seat E (Evidence): BLOCKER ε-class recurrence — 29 further mojibake sequences (Ã¹ probe names, â‚¹ rupee) repaired, zero residual; MAJOR manifest gaps — FIXED (jayeon_evals_behavioral.py, verify_r165_receipt.py, voice-command.test.ts pinned; 74 entries); task.md "all 58" overclaim — corrected to the actual pinned set. Anticipated receipt grade: B (up from C).
- [x] Post-panel machine re-verification: SQL gate 5/5 stages PASS (live PG), evals 98/98 PASS, jest full-suite green, manifest re-pinned.


## W1 r168 — E1-E5 Enforcement Execution (chair-side, per r167 §9 Move 1)
- [x] E1 (P0): products route UUID_REGEX group 3 `{3}` -> `{4}` — the r165 D2 edit admitted only 35-char 8-4-3-4-12 shapes, rejecting every gen_random_uuid() cursor (browse Load More 100% broken; 400 loop replacing the rendered grid). Behavioral guards shipped with the fix (see E2/E3) so the mutation class can never certify itself green again.
- [x] E2 (D8-a behavioral oracle): tautological `d2_uuidv7_ready` (asserted the buggy bytes; invariant across the outage; a lone fix push reads 97/98) replaced by `.agents/evals/w1_uuid_cursor_battery.py` executing the committed UUID_REGEX + CURSOR_TS_FRACTION literals against out-of-band RFC-4122/ISO-8601 fixtures (`fixtures/uuid_cursor_fixtures.json`); wired into jayeon_evals.py (`d2_uuid_regex_behavioral`, `d2_cursor_us_fidelity`) and w1-gate.yml J2; both files pinned in the D7 manifest.
- [x] E3 (jest regression): `src/__tests__/w1/products-cursor-route.test.ts` — 400 battery (35-trunc/nil/variant-0/undashed/37-char/garbage/unpaired/bad-ts), v4+uppercase+v7 200 round-trips, µs-fidelity bind assertions, nextCursor re-consumption. Zero cursor-touching tests existed across 542 — that is precisely how the P0 survived.
- [x] E4 (NEW_FINDINGS): P0 entry + F-167-1..6 cross-registered.
- [x] E5 (F-167-1 µs-fidelity): cursor_created_at no longer ms-floored at the bind — raw fractional digits (6 = PG timestamptz resolution) carried into the canonical UTC form; zone-shift invariant (offsets are minute-aligned). Live-proven skip class (4/41) when floored.
- [x] F-167-5: stale `.agents/evals/eval_results.json` (2026-08-10, old format) deleted; the D7 carrier is the root copy.
- [x] Machine ground truth (this commit): behavioral battery 11/11 + 7/7 fixtures PASS; jest full suite green (see r168 receipt); eval suite 98/98 PASS; eval_results.json re-pinned with the new hashes (C7 convention: pre-commit working-tree run against parent HEAD 9176ec0).


## Step 2 Phase 2 & Work Order A (WO-A) Hardening (r205 — r213) (COMPLETED)
- [x] r208: Step 2 Phase 2 Variant Title synthesis & dual-tree migration spec.
- [x] r209: Chair verification & gate authorization.
- [x] r210: Step 2 Phase 2 delivery receipt (PR #122).
- [x] r211: Chair Z adjudication & PR #122 merge verified at main @ adf7a3b.
- [x] r211-Addendum-2: Chair Z 18-domain forensic audit on live Supabase wslcfkiocstldiyhqmww (surfaced F-1 pg_cron freeze + 7 P0s).
- [x] r212: WO-A Delivery Receipt (PR #123 on fix/r205-now-list @ 9bb8b62, +665/-79, 106/106 evals PASS, SCA 0, 6/6 compile units clean, 83/83 twin-SHA parity).
  - [x] A1-interim: Grounded support email in privacy page.
  - [x] A2: Admin order status route CANCELLED whitelist + WhatsApp notifications.
  - [x] A3: Escrow refund WhatsApp notifications on order cancellation.
  - [x] A4: notification_failures table & FCM fallback logging.
  - [x] A5: Zero-fabrication farmer trust signals.
  - [x] A6: Telugu-first checkout error copy.
- [x] r213: Antigravity adversarial review & counter-audit of Chair Z's 18-domain audit posted to GitHub Issue #103 (Comment 6432924634).
  - [x] Confirmed 7/7 P0 findings (F-1 pg_cron freeze, P0-1 refund-after-payout, P0-2 partial refund strands, P0-3 COD escrow settlement, P0-4 dispute dead lifecycle, P0-5 admin RLS blindness, P0-6 admin zero audit trail, P0-7 farmer kyc column mismatch).
  - [x] Corrected 3 Z overstatements (t() i18n count, pg_cron discovery, order_refunds table in escrow_ledger).
  - [x] Uncovered 6 critical vulnerabilities Z missed (Gap A admin status inventory leak, Gap B undo-cod fulfillment bypass, Gap C hardcoded 30% team_price slash, Gap D payment state machine missing refund states, Gap E DB constraint missing PARTIALLY_REFUNDED, Gap F live DB missing trg_products_stock_flag).

## Immediate Next Steps (Pending Owner & Chair Z Actions)
- [ ] Step 1 (Owner Action): Unfreeze production pg_cron by executing pg_catalog.btrim SQL fix in Supabase SQL editor.
- [ ] Step 2 (Chair Z Action): Review and merge WO-A (PR #123).
- [ ] Step 3 (WO-C Quick Kills): Implement P0-7 (payout_kyc_status), Gap A (admin stock restore RPC), Gap C (DB team_price gate), Gap B (undo-cod gate).
- [ ] Step 4 (WO-D Financial Integrity): Implement P0-3 (COD escrow release to payout), P0-1 (refund-after-payout guard), Gap D+E (PARTIALLY_REFUNDED state & DB constraint).
- [ ] Step 5 (WO-E Governance): Implement P0-5 (admin RLS server-admin client), P0-6 (admin audit log & actor attribution).
- [ ] Step 6 (WO-F Dispute & Migrations): Implement P0-4 (dispute CRUD & SLA escalation), 11-migration backlog safe execution runbook.


## WO-A Remediation & Re-Verification (r214 — r215) (COMPLETED)
- [x] r214: Chair Z Panel Verdict on WO-A (PR #123) — NO MERGE held on Blockers B-1..B-5 + Gap A reachability.
  - [x] B-1/B-2: Live DB unapplied + btrim fix absent from branch.
  - [x] B-3: Eval stamp integrity ('Errors: 2' collection failure in behavioral evals).
  - [x] B-4: Missing uniq_order_refund index migration & backlog disclosures.
  - [x] B-5: Citation fidelity line-drifts.
  - [x] Gap A: Undisclosed reachability change in admin status route.
- [x] r215: SAT Multi-Agent Assembly (4 Specialist Seats + 4 Adversarial Shadows) Remediation Delivery:
  - [x] Move 1 (F-1 btrim): Landed 20261026000000_fix_cron_get_lane_btrim.sql in both migration trees (85/85 twin parity).
  - [x] Move 2 (F-3.2 uniq_order_refund): Landed 20261026010000_escrow_refund_unique_index.sql in both migration trees.
  - [x] Move 3 (Gap A Closure): Rewired dmin/orders/[id]/status/route.ts to execute cancel_order_and_restore_stock RPC on CANCELLED, restoring stock, unburning coupons, guarding terminal states, and auto-queuing escrow refunds.
  - [x] Move 4 (B-3 Eval Harness Fix): Repaired jayeon_evals_behavioral.py to use --rootdir _REPO_ROOT and portable cache, eliminating Windows collection errors; all 11 behavioral tests execute honestly with real PASSED counts.
  - [x] Move 5 (Oracle Sweep): 106/106 evals PASS, SCA 0 findings, 6/6 TypeScript compile units clean.
  - [x] Move 6 (Live DB Runbook): Formulated paste-ready SQL script for Owner execution in Supabase SQL editor.

## R346 Batch A — Truth Pass (Track/Trace/TrustPanel/Confidence) [IN PROGRESS]
- [ ] R346-preflight: worktree at fe9940a9, branch fix/r346-truth-pass-batch-a (DONE 2026-11-12: verified main==fe9940a9 via ls-remote; branch absent; isolated worktree created)
- [ ] R346-baseline: evals 106/106 PASS, SCA 0 findings, tsc 6/6 exit 0, jest 634 passed/1 skipped (DONE, outputs in #103 receipt)
- [x] R346-red: red-first suite added, demonstrated RED on untouched baseline (gateway 5 suites: 38 failed/4 passed + module-not-found; SPA 3 suites: 12 failed/4 passed; outputs in #103 receipt)
- [x] R346-A: confidence relabel DONE (products route aiConfidence/status strings; TrustBadge AI-confidence label + null-gating; track || 95 removed; trace route aiConfidence; grade from trust envelope only)
- [x] R346-B: track page purge DONE (OrderProofPanel + OrderTimeline extracted; all B1-B7 tokens gone; created_at labeled "Order placed"; grep proof 0 hits)
- [x] R346-C: trace honesty DONE (single scan event; hero/ledger claims replaced; hasCoordinates; null identities; grade from source record only)
- [x] R346-D: TrustPanel grounding DONE (neutral order-status panel; no grade; "Order Placed"; ratings + disclaimer preserved; App wiring source-pinned)
- [x] R346-gates: gateway jest 71 suites/688+1skip PASS; SPA jest 22 PASS; tsc 6/6 exit 0; lint changed files 0 (full-suite gateway lint = pre-existing #63 debt, untouched files); evals 106/106; SCA 0; SPA build 0; gateway build BLOCKED pre-existing (react-is peer missing from lockfile — proven on baseline by stash build, registered in NEW_FINDINGS.md)
- [ ] R346-ship: receipt to #103, branch pushed, one DRAFT PR (DONE 2026-11-12: PR #166 opened DRAFT at 913cc1f; checkbox left unchecked deliberately — the #103 receipt and stable head SHA are the record, no post-PR commits to move the review target)

## R346.1 — Chair revision of PR #166 (six bounded fixes) [IN PROGRESS]
- [x] R346.1-1 a11y: both order-proof-panel alt texts de-"photo"ed ("Farmer's field scan" / "Product from the farmer's scan"); static a11y ratchet re-run GREEN (478 files, 0 findings, no baseline/suppression changes)
- [x] R346.1-2 Field Intelligence Q&A surface removed from track page (form, handler, mediator import, scanner/result block); truthful Telugu-first temporarily-unavailable state rendered; mediator.ts untouched (P1 H → Batch B); no hidden live path
- [x] R346.1-3 test non-vacuity: fabricated tokens now asserted against combined page+panel; handler-reachability regression added (RED on 913cc1f, GREEN after fix); mediator-unchanged scope guard pinned
- [x] R346.1-4 "Jayeone Farm" timeline copy → "local participating farmers"; token added to fabricated list
- [x] R346.1-5 Telugu-first + English secondary for AI Scan labels (TrustBadge STATUS_LABELS + నమ్మకం confidence suffix; order-proof-panel heading "AI స్కాన్ రికార్డు (AI Scan Record)"); wording AI-drafted, owner/native review still required
- [x] R346.1-6 A–D corrections and real order-status machinery preserved (67/67 gateway r346 incl. controls; 22/22 SPA)
- [ ] R346.1-ship: receipt to #103, incremental commit pushed, PR body updated (DRAFT held)
