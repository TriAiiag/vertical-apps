# Backend Foundation Findings — WO-BF-001 Phase-0 (2026-11-05)

> **⚠ CORRECTION ROUND r1 APPLIED (2026-11-06) — read [`WO-BF-001-phase0-correction-log-r1.md`](../../reviews/WO-BF-001-phase0-correction-log-r1.md) alongside this register.** Four conclusions below were corrected (marked `【r1】`): the F-01 merge-order nuance, the severity-frame classification, the "FALSIFIED: KYC revocation race" line, and CUSTODY-1. Two findings were added (F-14, F-15 — appended at the end of the P0/P1 sections). Original text is preserved; corrections are inline-blocked, never silent.

**Auditor:** Chair Z (read-only verification seat) + 6 domain seats + 3 adversarial shadows (real subagent runs; see `docs/agent-governance/backend-review-execution-receipt.md`).
**Evidence base:** all 67 changed files across the five workstreams at exact heads (main `902d900`, PR #142 `73c0036b`, PR #143 `2ef40678`, PR #146 `f4b409f`, r181-app `fe245bda`, r181-wf `2897acef`), 36 read-only live-DB probes (p0–p36, 2026-11-05), GitHub API inventory (123 calls), SHA-256 manifests, cache-integrity re-fetch (PASS).
**Severity frame (verified):** `auth.users = 0`, `farmers.user_id IS NOT NULL` count = 0, 36 synthetic farmers, 0 COD orders.
> **【r1 correction 2026-11-06】** The blanket "Every client-side attack path is latent-live, not active" below was **wrong** for anonymous paths — they need no principal, so `auth.users = 0` is irrelevant to them. Corrected taxonomy (re-derived live, census committed): **ACTIVE today** = anonymous reads on **21 tables** (SELECT `USING true` to public/anon + anon SELECT grant) incl. `farmers` (36 phone / 36 name / 35 GPS populated; bank/IFSC/PAN/UPI empty today) + anonymous `wishlists` DELETE/INSERT; **LATENT** = F-01/F-03/F-12-writes/F-10 and `customers` authenticated-CRUD. DB-policy layer CONFIRMED; HTTP layer UNVERIFIED (archived anon key 401) — no demonstrated HTTP exfiltration is claimed. P0 = must close before merge+apply+first-real-user (launch blocker). Findings activate on merge for schema-coupled items.

**Every authenticated-principal attack path is latent-live, not active.** P0 = must close before merge+apply+first-real-user (launch blocker). Findings activate on merge for schema-coupled items.

## Deduplication map (seat IDs → canonical)

| Canonical | Same finding filed as |
|---|---|
| F-01 | PAY-N10 = SEC-N1 = API-N5 = QA-N8 = G11 |
| F-02 | SEC-N2 = PAY-N22 + SHADOW-N2 (generalized class) + MIG-N1 (survival-through-chain) |
| F-03 | SHADOW-N1 (profiles.role) |
| F-04 | PAY-N11 + PAY-N12 = SEC-N5a/b (CTO c2/c3) |
| F-05 | CTX-N1 (r180) — re-verified 98% |
| F-06 | API-N1 = PAY-N17 = QA-N1 = SEC-N9 |
| F-07 | SEC-N7 = PAY-N16 = PAY-N2/N3 (r180) |
| F-09 | QA-N5 + SHADOW-EF-1 + V10 |
| F-10 | SEC-N6 + SHADOW-N3 |
| F-11 | OPS-N1 (+ extensions) |

## P0 — launch blockers (latent-live: no auth users exist today)

### F-01 — `farmers.payout_kyc_status` is client-writable; PR #142's entire KYC gate chain keys on it (CONFIRMED, 92%)
- **Evidence (live, policy layer):** table UPDATE granted to anon+authenticated (p5, authoritative re-check p36); column UPDATE+INSERT on `payout_kyc_status` granted to anon+authenticated (p5b, p36); `farmers_update_self` UPDATE policy `USING/WITH CHECK (auth.uid()=user_id)` — row-scoped only, **no column restriction** (p14); **zero triggers** on farmers (p15); all 5 farmers policies PERMISSIVE (p14/p29).
- **No workstream closes it:** grep of PR #142's four `20261104*` migrations — zero POLICY/GRANT/REVOKE/TRIGGER/ALTER on `public.farmers` (shadow-verified occurrence-by-occurrence: comments, subqueries, FK target, and `UPDATE farmers SET payout_kyc_status` inside the service-role-only verify RPC only). PR #143's `20260817000000` re-creates `farmers_update_self` identically.
- **Consequence:** an authenticated farmer `PATCH /rest/v1/farmers` with `{"payout_kyc_status":"VERIFIED"}` passes every gate PR #142 builds (release HELD_FOR_REVIEW check, claim JOIN, settle gate 3b, admin approve) — the use-time gate architecture is keyed to an attacker-writable column. PR #142's own docs (`docs/payout/payout-kyc-verification.md:28-29,79`) claim this is impossible "by route or by RLS" — **falsified at the DB layer**.
- **Merge-order nuance (shadow-AB):** ~~PR #143's pending `20260817000000:93-97` drops `farmers_update_self` — after that chain applies, the user_id-space PATCH path dies~~ **【r1 correction 2026-11-06】WRONG — the migration drops AND recreates the policy identically (lines 97–101); it SURVIVES the #143 chain, and no later migration drops it. The user_id-space PATCH path does not die.** The surviving `Farmer updates own record` (`auth.uid()=id`) remains dead for all 36 current rows (p22: 0/36 id=user_id). Residual after WO-0's REVOKE = grants only.
- **Fix (WO-0):** `REVOKE UPDATE(payout_kyc_status), INSERT(payout_kyc_status) ON public.farmers FROM anon, authenticated;` + drop the blanket table UPDATE grant + `BEFORE UPDATE OF payout_kyc_status` trigger rejecting changes not originating from the verify RPC (+ optionally pin vocabulary with CHECK). Red-first test: authenticated PATCH own row → 42501/403; service-role RPC still flips status + writes audit row.

### F-02 — Systemic world-read policy class: 27 client-role permissive policies across 24 tables (CONFIRMED, 93%)
- **Evidence:** full live policy dump p29 (157 policies / 76 tables) quantified by SHADOW-AB: 25 SELECT `USING true` TO public + wishlists DELETE `USING true` + INSERT `WITH CHECK true` (24 tables).
- **PII/financial-relevant members:** `farmers` (`Enable read for all` — plaintext `bank_account_number`, `bank_ifsc_code`, `pan_number`, `phone`, GPS), `saved_addresses` (`Addresses read based on phone` — name lies, qual is `true`: world read of `full_address`, `customer_phone`, `label`), `wishlist_items` + `wishlists` (world read incl. `customer_phone` → bulk phone enumeration), `profiles` (`Public profiles are viewable by everyone` — `phone`, `role`), `farmer_profiles`, `disease_detections`, `field_observations` (two duplicate permissive SELECTs — direct off-book+repo coexistence proof), `customers` (`Farmer full access customers` ALL TO public `USING (auth.role()='authenticated')` — any authenticated principal gets full CRUD on all customer rows).
- **Name-vs-qual audit (shadow):** `notification_failures` "Authenticated admins read…" is `USING true` to all authenticated — the name lies. This class of lying policy names needs a sweep.
- **Contrast (control exists but inconsistently applied):** `orders` carries `deny_anon_orders USING false`; `address_book` denies all; `customers` has a real deny-anon-INSERT. The deny pattern exists in the codebase.
- **Fix (WO-0, r239 sweep):** drop or replace each permissive policy with owner-scoped or explicit-public-content policies; column-restrict `profiles`/`farmers` public reads to genuinely public fields; red-first RLS negative tests with distinct identities (fills test-matrix cell T2).

### F-03 — `profiles.role` self-elevation to the admin surface (CONFIRMED at DB layer, 90%)
- **Evidence:** column UPDATE on `profiles.role` granted to authenticated AND anon (p36); `Own profile` ALL TO public `USING (auth.uid()=id)` — column-unrestricted (p35); profiles triggers protect **phone only** (`ensure_profile_phone_unchanged` body read; `on_customer_profile_created` only auto-links customers on INSERT); `role` is the single role-truth for `with-auth.ts:47-58` and `route-guards.ts` (`requireAdminSession` path 2, `requireRole`) — 35 files gate admin routes on it (code-search).
- **Consequence:** once one authenticated user exists, self-`UPDATE profiles SET role='admin'` reaches the admin operational surface. The three PR #142 money admin routes are NOT reachable this way (signed-cookie `verifyAdminSession`), but ~35 other admin files are.
- **Fix (WO-0):** REVOKE column UPDATE on `role` from anon+authenticated; role changes via service-role RPC only; add to the trigger or a new one.

## P1

### F-04 — payout-setup family: dead on live + wrong identity space (CONFIRMED, 93%)
- `*_encrypted` columns absent live (36 cols, p2; `20260825000005_encrypt_bank_fields` unapplied, p1 — creates `bank_ifsc_encrypted`, NOT `bank_ifsc_code_encrypted`; earlier briefing paraphrase error corrected). Route on main AND PR #142 selects/writes them (PR `:31,122,126,134`); live failure today: GET→404 (PGRST204 mislabeled), POST→404 (identity mismatch trips first, p22). Pre-existing on main; PR #142 neither fixes nor worsens (POST failure shifts 403→404/500 after identity fix). r181-app fixes identity (`.eq("user_id", …)`) and is the correct variant but still requires the #143 chain for the encrypted columns.
- Identity bug (PAY-N12/SEC-N5a): `.eq("id", session.userId)` at PR `:26,32,95,133` — `session.userId` is the auth UUID (with-auth.ts:71); canonical link is `farmers.user_id` (FK p19). Tests mask it by injecting identical UUIDs.
- **Fix:** adopt r181-app's identity mapping; apply migration chain before/with route deploy; add a route↔**live**-schema contract gate (not repo-chain — QA-N11: current tests validate against the repo chain 39 cols vs live 36).

### F-05 — CTX-N1: frontend never sends Authorization; feature dead end-to-end (CONFIRMED, 98%)
- `useFarmCompanion.ts:32` bare `fetch("/api/farmer/context")` (no header, no credentials option); `withFarmerAuth` → `with-auth.ts:24-29` returns 401 `{error:'Missing authorization'}` without Bearer (no `success` field → caller's `data.success` falsy → `farmer=null`, silent degradation); no alternate attach path (proxy.ts only gates; next.config has no rewrites). Blocked twice (edge 401 + route 401). **No workstream touches the frontend plumbing.**
- **Fix (WO-6):** attach `Authorization: Bearer ${session.access_token}`; integration test: no header → 401, valid Bearer → 200; component fetch-spy asserts header.

### F-06 — KYC-gate product decision contradiction + same-file test conflict (CONFIRMED; decision required)
- PR #142 removed the config-time gate (r233 "Option A: use-time only", route `:79-91`); r181-app re-added it (`:175-177`). Both edit the same file from base `902d900` (overlapping hunks — OPS-N4). Tests contradict: wo-e `L344-352` expects 200+update for UNVERIFIED farmer; r181 P3 expects 403+no-write. Second merge goes red regardless of order until decided.
- **Adjudicated recommendation (shadow-CD, Chair concurs):** r233's premise "stored payout details are inert" is falsified by live code — `activate-payout-upi` cron (`:15-37`) activates any staged UPI after 24h with no KYC check (F-07). **Conditional-C:** keep the config gate until F-07 is fixed in the same merge train; then Option A is the better end-state (rebase r181-app's hardening onto #142's route, drop the gate). **Block exactly one combination: Option A merged while F-07 is unfixed.** Owner ratification required.

### F-07 — activate-payout-upi cron: no KYC recheck, no CAS, no error accounting (CONFIRMED, 95%)
- Main `:15-37`: no KYC filter; `.eq('id', farmer.id)` update with values read earlier (no compare-and-set on `payout_upi_pending` — a newer request in the read→write gap is silently discarded); `updated++` unconditional, no `.select()`/error inspection; `result || {skipped:true}` masks failure. Untouched by PR #142 (PAY-N2 re-confirmed). No `activate_payout_upi` RPC exists (p21).
- **Fix (WO-5):** KYC conjunct + `.eq('payout_upi_pending', readValue)` CAS + affected-row accounting.

### F-08 — Off-book permissive policies survive PR #143's chain (CONFIRMED; folded into F-02's sweep)
- #143's catalog-driven wipe covers `family_members` only; the 27-policy class above survives the merged chain (drop-by-name mismatches). PR body registers the gap ("blanket-grant security holes survive this chain by design … P0-1 (r239)") — honest, but it means **merge of #143 alone does not close F-02**.

### F-09 — Test-evidence chain gaps: strongest suites not CI-certified (CONFIRMED with settlements)
- `test_async_payout_queue.py` (T5/T6 — the KYC-race and claim-concurrency suites) **absent from the CI behavioral registry at every ref** — no green checkmark can ever certify it (SHADOW-EF-1).
- `eval_results.json` in PR #142: stamped at parent SHA `902d900` + `working_tree_dirty:true` (self-disclosed c7); no behavioral entries for the r242 additions; skip-tolerant scoring (`behavioral_C2_negative_quantity`: Passed 1 / Skipped 14 → score 1).
- **Settled favorably (shadow-EF, workflow-file reads):** `behavioral-evals.yml` runs a real `postgres:15` service container, applies the full repo chain via conftest, and the registry at pr142 head includes `test_release_escrow.py` (12 entries) and at pr143 head `test_family_member_rls.py` (13); all-skip ⇒ red (strict) unless `JAYEON_TREAT_NOT_RUN_AS_PASS=1` (unset in CI). So the green PR-head runs DO certify release-escrow and family-RLS suites executed ≥1 test, 0 failures, vs fresh PG. Per-test outcomes and `test_async_payout_queue` remain uncertified. **ci.yml also has a Playwright E2E job** (smoke + personas incl. rural-2G, hermetic mock server) — "no E2E anywhere" was evidence-scoped, not repo-true; journey coverage still unknown.
- **Fix (WO-3):** wire the queue suite into the registry in the same PR that lands it; re-stamp eval_results at the merge SHA with clean tree; commit jest/pytest JSON output as artifacts.

### F-10 — `claim_pending_refund`: EXECUTE to authenticated + returns the claimed escrow row (CONFIRMED, split)
- ACL (p6) + migration `20260827000001` source: `RETURNS public.escrow_ledger … RETURN job` — every authenticated caller reads the full claimed row (amount, order_id, metadata with Razorpay ids, error_log) → **P2 info-leak (SHADOW-N3)**; claim-and-abandon loop = refund-latency DoS, self-healing on pause (300s lease), no fund loss → **P3 today / P2 at launch**.
- **Fix:** `REVOKE EXECUTE … FROM authenticated` via a NEW migration (applied files must not be edited), restrict the RPC return type.

### F-11 — Sandbox secret stowage (OPS-N1) — REMEDIATED this round (see receipt)
- Pre-remediation: `.ghtoken`, `.vctoken`, `.env`, `r110-work/secrets.json`, `r88-work/.keys/db.env`, 3× `.env.production` under checkouts — all git-tracked (mode 755), remote URL embedded the PAT. Exposure proven **local-only** (remote content 404; secret-bearing commits only on local history). Remediation executed 2026-11-05: untracked (local commit `e7ce284`), gitignored, chmod 600, remote de-embedded. **Token rotation still recommended** (owner previously deferred — re-flagged).

### F-12 — Storage: cross-tenant write on live buckets + public vaults (CONFIRMED; reasoning corrected)
- farm_videos / review_images: INSERT policies' WITH CHECK is bucket-only (RLS INSERT semantics: USING inapplicable — the "empty qual" framing was corrected by shadow-CD; conclusion stands): any authenticated user can write **any path** in these buckets; both buckets exist and are `public=true` (p27) → world-read via public URLs. Plant-new-only (no UPDATE/DELETE policies).
- `jayeone-vault` and `purity_records` buckets are `public=true` with **zero storage policies** (p7 covers only farm_videos/review_images) — a "vault" bucket public-by-flag (content probe pending, P3).
- **Fix:** per-bucket owner-prefix WITH CHECK `((storage.foldername(name))[1] = auth.uid()::text)`; make vault buckets private.

### F-13 — `public-uploads` FOR ALL TO PUBLIC in #143's chain (CONFIRMED latent)
- `20260814000005:90-91` `"Users access own uploads"` FOR ALL, no TO → PUBLIC, `USING (bucket_id='public-uploads' OR …)` — first disjunct grants everything to everyone on that bucket once it exists (live: no such bucket today). #143's later storage DROPs target different names. **Fix before any bucket creation:** `FOR SELECT TO public` + owner-scoped writes.

### F-14 — 【r1 NEW, P0】 `process_checkout`: SECURITY DEFINER RPC granted to `authenticated` trusts caller-supplied money values (CONFIRMED + clone-reproduced)
- On `main` (`20261021200000:26-198`): the RPC accepts `p_total_amount`, `p_payment_status`, `p_payment_method`, and item `price_locked` from the caller and stores them verbatim; quantity/stock guards are real; canonical prices are never recomputed from `products`; a `PAID` status is never checked against a provider event; `'PAID'` passes the orders CHECK vocabulary. The normal app path (`CheckoutService`→`PriceResolver`→`OrderPersister`) computes prices honestly, but the same `GRANT EXECUTE ... TO authenticated` lets any signed-in caller invoke the RPC directly via PostgREST.
- **Clone reproduction (r183, disposable PG 16.2):** `SET ROLE authenticated`, fabricated `total=1` paise / `price_locked=0` / `PAID` → order persisted with fabricated values, inventory really decremented, `customers.total_spent` corrupted; anon denied. Downstream amplifiers: release amounts aggregate `order_items × price_locked`; COD holds use `orders.total_amount`; the webhook's amount-reconciliation guard is skipped for already-PAID orders (`webhook/route.ts:291-295`).
- **Fix (WO-0b):** DB-owned canonical pricing (derive from `products` inside the RPC; accept only product_id+quantity), restrict accepted `p_payment_status` to non-terminal states, terminal transitions only via webhook/admin RPCs; red-first direct-RPC regression test.

### F-15 — 【r1 NEW, P1】 `orders.farmer_id` is never populated; the farmer order-read policy is vacuous for real orders; single-column design cannot represent multi-farmer orders (CONFIRMED)
- No writer populates `orders.farmer_id` anywhere (both checkout RPC INSERT lists omit it; `OrderPersister` never assigns it; multi-ref exhaustive grep: zero writers, only readers — trust-signal counters that therefore always see zero rows). The family-RLS test seeds it directly, bypassing the real checkout path. With `farmer_id NULL`, `NULL IN (...)` never satisfies "Farmer reads orders" — dead code for real orders. The app's farmer-orders route compensates operationally via service-role + `order_items` derivation (authorization in app code, bypassing RLS).
- **Domain mismatch:** escrow/payout computes per-farmer amounts via `order_items → products.farmer_id` (`20260912000000:268-274`); one order spanning multiple farmers is a designed case a single `orders.farmer_id` cannot represent.
- **Fix (amends WO-1/WO-3):** derive seller ownership through `orders → order_items → products.farmer_id` or a normalized order–farmer relation; do NOT merely index/populate `orders.farmer_id` (MIG-N2 index step superseded). Real checkout-path tests: authenticated + guest, incl. a two-farmer cart, asserting visibility and cross-farmer isolation.

## P2 (selected; full detail in seat reports `r181-work/agents/`)

> **【r1 note 2026-11-06】** `r181-work/agents/` and the individual seat/shadow reports were **lost to sandbox recycling** (never committed). This round's equivalent — two adversarial shadow reports with committed evidence — lives in `docs/agent-governance/phase0-r1-evidence/`. See the correction log §2 for the ledger reconciliation and the citation-survival map.

- **PAY-N13** `verify_farmer_payout_kyc` accepts empty/NULL evidence (`DEFAULT '{}'`, COALESCE, no content validation; actor = caller-supplied text) — service-key-only door, but the audit trail can certify nothing. Fix: require evidence schema + derive actor.
- **QA-N3 + PAY-N18** NULL-unsafe `<>` guards in COD RPCs (`20261104000001:92,97,161,166`) fail open on NULL rail/status **and the wo-e test pin (`L132`) locks the vulnerable operator** — a complete fix flips the pin red (update pin + guard together to `IS DISTINCT FROM`).
- **PAY-N19** settle gate 3b reads farmers without `FOR SHARE` (ms-window race; manual last-mile bounds it). **【r1 2026-11-06: race REPRODUCED on a disposable clone with the verbatim #142 function — payout PROCESSED with farmer SUSPENDED; `FOR SHARE` fix verified effective (structured kyc_hold). Upgraded to a WO-3 must-fix with regression test; release-time KYC read (20261104000000:145-148) has the same unlocked pattern and needs the same treatment + a recurring quarantine sweeper for stranded PENDING rows.]**
- **PAY-N20** cron/payout catch-path rewrites status without state guard (`:162-177`).
- **PAY-N21** deploy-order coupling: admin COD routes call RPCs that exist only post-`20261104*`; live is 32 repo-migrations behind if #142 merges.
- **MIG-N2** orders.farmer_id FK added without index (contradicts the PR's own AGENTS.md §5 rule applied to harvest_logs/family_members).
- **MIG-N9** family-RLS fixture `pytest.skip`s if policy absent (skip≠fail; compensated by static pin).
- **MIG-N11** repo migration history is not a faithful record of live (21 orphans; applied `20260818100000` content diverges from live state — post-apply edit or masked no-op).
- **OPS-N2** stale "CI down since 10/13" claims ×6 on r181-wf (conflation of PAT-scope 403 with outage; green CI runs predate the 12:13:35Z commit). **OPS-N3** `pr146-adjudication-comment.md:3` "delivered … in #103" — ambiguous anticipatory claim (nothing posted since 10-25); reword before paste. **131→139 lines** error ×2 (i103-receipt:9, adjudication-comment:3).
- **OPS-N4** pr142 × r181-app same-file conflict (overlapping hunks on `payout-setup/route.ts`); neither staged PR body warns the rebaser.
- **OPS-N9** fail-loud drift monitor has no notification path; secret check after `supabase start`; first real run post-secret opens a large auto-PR (80↔87) — pre-announce.
- **SHADOW-EF-4** merge order needs STEP 0 (F-01 remediation before #142) — folded into roadmap.
- **SHADOW-N4/N5/N6** edge lane accepts any `jayeone_admin_session` cookie by presence (non-admin routes); legacy IFSC returned unmasked on GET (pr142+main `:48`); admin client proceeds on placeholder keys with console.warn only.
- **API-N3** alerts best-effort, no transactional outbox (crash post-commit = lost security alert; `sendWhatsAppAlert` boolean return ignored). **API-N2** revenue embedded `.in()` filter never probed live. **API-N6** partial refunds not netted; unbounded queries.
- **QA-N6/N7** cron `kyc_hold` guard untested; LLM quota race unfixed and untested (two-session test requested by CTO still absent).
- **CUSTODY-1** PR #146 payout candidate committed bytes = `1f0dd47b24e3b5e7…`, handoff claims `79e5602c…` — ~~**persists at head f4b409f** (re-verified twice this round)~~ **【r1 correction 2026-11-06】RESOLVED — EOF-newline artifact, no custody defect: `sha256(bytes + "\n") = 79e5602cc449…` matches the handoff claim exactly (chair + shadow-P1 independent recomputations). WO-7 re-scoped to documentation hygiene.** All other handoff behavior claims verified TRUE.

## P3 (notable)

PAY-N14 (COD backfill makes `legacy_no_hold` unreachable — population empty, p34: 0 COD orders), PAY-N15 (escrow HOLD=total_amount vs RELEASE=Σitems — COD-rail only; Razorpay rail documented and symmetric; missing partial-unique PENDING-hold index), MIG-N4/N5/N6/N7/N8/N10/N12, SEC-N8 (audit table append-only vs non-service roles only + owner bypass), SEC-N10/N11, API-N4/N7–N12, OPS-N5/N6/N7/N8/N10, SHADOW-2 (processed_webhooks app-orphaned; live dedupe = webhook_events), MIG-N3 **REFUTED/closed** (UNIQUE exists live, p23b; rename preserves it; table app-orphaned anyway).

## Prior-findings scoreboard (WO §2)

- **CONFIRMED (reproduced at current heads):** F-01/F-02/F-03 (new depth), F-04 (both halves), F-05, F-07, F-09 (with favorable settlements), F-10, F-12, F-13, **F-14/F-15 (r1 additions — clone/source-confirmed)**, PAY-N13/N18/**N19 (r1: reproduced)**/N20/N21, MIG-N1(→F-08)/N2/N4/N9/N11, OPS-N2/N3/N4/N9, DRIFT-1 superseded-by-fact (live orders has NO farmer_id FK at all — p19 exact map captured). ~~CUSTODY-1~~ **【r1: moved from CONFIRMED to RESOLVED (EOF-newline artifact — see P2 entry).】**
- **FALSIFIED (fixed or disproven):** ~~KYC revocation race on the money path (settle gate 3b under FOR UPDATE + structured kyc_hold — PAY-N19 residual only)~~ **【r1 2026-11-06: this line was an OVER-CLAIM and is RETRACTED — the payout-row FOR UPDATE does not lock the farmers row; the race is open and was reproduced on a disposable clone (PAY-N19, see P2 entry and correction log §C-C). Moved to CONFIRMED-by-reproduction.]**; empty-evidence at the review route (route no longer sets KYC); suspended-payout bypass (claim JOIN + quarantine); webhook UNIQUE loss (MIG-N3); PR #142 self-stamp VERIFIED (deleted + test-pinned); r181 test envelope shapes (real SDK contract); admin/cron guard weakness rumors (signed HMAC-SHA256 8h timing-safe cookie; timing-safe cron secret, 503 fail-closed — verified from source this round); "CI outage" (CI recovered — 10/9/3 green on heads; check-runs 403 is PAT scope). **【r1 note: green CI is ADVISORY ONLY — `main` is unprotected with required checks off; no server-enforced merge barrier exists.]**
- **UNVERIFIED (named evidence needed):** HTTP-layer PoCs for F-01/F-02/F-03 (stale wrapped anon key; one staging-clone PATCH+GET settles all three); deployed-vs-HEAD parity on Vercel; "production 46 commits behind"; per-test CI outcomes (no job logs); prior-round (r180/lost-session) agent-execution claims (session-bound; prompt hashes verified 4/4, execution unfalsifiable); 18/28 pending migrations outside evidence cache.
