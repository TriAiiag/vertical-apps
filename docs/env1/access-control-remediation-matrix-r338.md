# ENV-1 / R325 access-control findings — source-backed least-privilege remediation matrix + clean-PG regression plan (r338)

> **Status:** DESIGN ONLY — prepared per the owner-approved recovery dispatch of 2026-11-10, §4 ("audit and design only until environment gates permit implementation"). **No grant, policy, migration, or configuration change has been applied to the live Tokyo project or anywhere else.** No live query was run by Z in preparing this document; every source claim below is a tracked-file citation at `main@fe9940a9f2879616a43c815865ca3e138a4d9f21` (fresh clone; working tree clean).
> **Consumer:** Antigravity is instructed to independently attack this matrix and check legitimate app journeys that would break. Chair/owner adjudicate. Live remediation of Tokyo remains forbidden until a separate work order authorizes it (Tokyo stays forensic-only per R325.1 §6).
> **Evidence convention (discipline §3):** each claim carries basis + state. `[S]` = source-read at the pinned SHA (file:line); `[L]` = live-catalog evidence already on record (Chair R325.1/R325.2/R325.3 captures — not re-run by Z); `[U]` = unknown / NEEDS-HUMAN.

---

## Part A — Findings → remediation matrix

### A.1 Root-cause class (read this first)

The three overbroad **live** policies named in R325.1 do **not exist in the tracked migration corpus** — verified by exact-string search over all 87 root migrations: `Enable read for all` (farmers), `Farmer full access customers` (customers), `Public profiles are viewable by everyone` (profiles): **0 hits** `[S]`. They originate from (i) the applied-but-superseded original revision of remote ledger version `20260807001900` (r324.1 §4: the applied variant of `harden_rls_policies` is the file's *original* revision; the tracked `20260807100000` is a later, **unapplied** revision), and/or (ii) Layer-0 pre-ledger objects (r324 F-5: 97 unattributed live policies).

**Consequence:** a clean local build from the canonical tracked chain does **not** reproduce the live over-permissive state. The remediation therefore splits into two disjoint work streams:

- **W-STREAM-1 (clean-build truth):** prove, on disposable local PG17 from the 87 canonical migrations, that the built policy/grant set is least-privilege, and repair the residual defects found in the tracked source itself (A.2/A.3 below). This is the regression plan in Part B.
- **W-STREAM-2 (live-Tokyo delta, GATED):** a forward migration that would drop the three permissive policies and tighten grants on the live forensic project — **design artifact only**; execution requires a separately authorized security work order, backup/rollback plan and post-change tests (R325.1 §6.2, R325.2 "no broad blanket REVOKE… authorized"). Not drafted as executable SQL in this document on purpose: per repo discipline (`.agents/AGENTS.md` §2), FUNCTION/TABLE/POLICY remediation must be dynamic (`IF EXISTS`, `pg_proc` iteration), and a rushed static draft invites the 42725 class.

### A.2 Matrix (finding → tracked-source state → target → journey compatibility)

| # | Live finding (R325.x) `[L]` | Tracked-source state at `main@fe9940a9` `[S]` | Root-cause class | Least-privilege target (design) | Legitimate journeys at risk + compatibility action |
|---|---|---|---|---|---|
| M-1 | **farmers**: anon `SELECT` grant + policy `Enable read for all` (SELECT, `TO public`, `USING true`); PAN/bank/IFSC/UPI/phone/lat-lng columns; 36 rows | `20260807100000_harden_rls_policies.sql:33-40` — `Farmer reads own record` FOR SELECT `USING (auth.uid() = id)`; `Farmer updates own record` same predicate. `20260817000000_security_advisor_hardening.sql:93-100` — `farmers_update_self` FOR UPDATE `TO authenticated USING (auth.uid() = user_id) WITH CHECK` | Live drift (applied original revision / Layer-0), **plus a tracked-source predicate defect** (below) | (a) DROP permissive policy; (b) `REVOKE ALL ON public.farmers FROM anon`; `REVOKE` INSERT/UPDATE/DELETE from `authenticated` leaving owner-scoped RLS on SELECT/UPDATE; (c) fix owner predicate to `auth.uid() = user_id` | **Defect in the tracked target itself (new, source-level):** `20260807100000:34,39` uses `auth.uid() = id` on farmers — `farmers.id` is `gen_random_uuid()` PK (`20260730000000_init_schema.sql:45`), never the auth user id; the link column is `farmers.user_id` (`:46`, UNIQUE, nullable — 36/36 NULL live per #145). `20260817000000:96` already uses the correct `user_id` predicate for UPDATE. The SELECT policy must be re-based on `user_id`, else the "least-privilege" target is an always-false predicate. All current farmer reads go through `getSupabaseServerAdmin()` (service_role, RLS-bypassing) — verified for `/api/public/farms` (`api/public/farms/route.ts:7`), `store/page.tsx:4,26,49`, `api/products/*`, `api/onboard`, `api/sms-ingest` `[S]` — so anon/`authenticated` table grants on farmers have **no server-route dependency**. No client component queries farmers `[S: rg over apps/ for `.from('farmers')` — matches only in server/admin code, dev scripts, and the `apps/simu` internal simulation app (own clients, not the storefront)] |
| M-2 | **customers**: `authenticated` SELECT/INSERT/UPDATE/DELETE grants + policy `Farmer full access customers` (ALL, `TO public`, `USING auth.role() = 'authenticated'`, no `WITH CHECK`); 55 rows; names/phones/addresses/consent/spend | `20260825000000_add_missing_rls.sql:213-223` — `owner_reads_own_customer_row` FOR SELECT `TO authenticated USING (user_id = auth.uid())`; `service_role_all_customers` FOR ALL `TO service_role` | Live drift (Layer-0; policy absent from corpus) | (a) DROP permissive policy; (b) `REVOKE INSERT, UPDATE, DELETE ON public.customers FROM authenticated` (owner-scoped SELECT via RLS; all writes already flow through service-role routes or SECURITY DEFINER triggers: `link_customer_to_auth()` `init_schema.sql:141+`, checkout RPCs) | **One real client-side consumer found (the zero-payload class the dispatch names):** `store/cart-drawer.tsx:77-82` runs, from the browser client (guest ⇒ anon role), a **head-only count** `.from('customers').select('*',{count:'exact',head:true}).eq('status','active').ilike('area', …)` to size a delivery pod. Under owner-only RLS this count silently returns 0 for guests (degraded pod banner, no crash). Options for Chair: **(α)** move the count server-side (new tiny API route with service_role returning only the integer — recommended: no schema/policy change, PII never crosses the wire); **(β)** narrow column-level grant `GRANT SELECT (status, area) ON customers TO anon, authenticated` + a `FOR SELECT USING (status='active')` policy limited to those columns — works but widens the anon surface and must forbid `*` expansion; **(γ)** SECURITY DEFINER RPC `count_active_pod_members(pod)` returning only the count. Also `admin/customer-list-dashboard.tsx`, `api/admin/customers/*`, `api/sunday-blast` all use the admin client `[S]` — unaffected |
| M-3 | **profiles**: policy `Public profiles are viewable by everyone` (SELECT `USING true`) + anon SELECT; 0 rows today | `20260807100000:7-17` — `Owner reads own profile` FOR SELECT `USING (auth.uid() = id)`; `Owner updates own profile` UPDATE same. (Profiles.id = auth.users.id — predicate is **correct** here, unlike M-1) | Live drift (applied original revision) | (a) DROP permissive policy; (b) `REVOKE SELECT ON public.profiles FROM anon` (keep owner-scoped authenticated SELECT) | Signup survives: `handle_new_user()` is SECURITY DEFINER (`init_schema.sql:15-27`) and bypasses RLS. Server readers use admin client (`admin/layout.tsx`, `receipt/[id]/page.tsx:3,55,70` — the receipt page uses `sessionClient` **only for the logged-in user's own session**, falling back to admin for guests `[S]`). No client component reads profiles directly `[S]` |
| M-4 | `get_farmer_trust_signals(uuid)` — SECURITY DEFINER, EXECUTE granted to **anon** + authenticated (R325.2 §1) | `20261024000000_fix_farmer_trust_signals_rating.sql:32-33` — `REVOKE … FROM PUBLIC; GRANT … TO authenticated, anon, service_role`; body `SET search_path = public`, returns aggregates only (order count, avg rating, plot count — `20260814000003_trust_signals_rpc.sql:33-53`) | Tracked-source design decision (grant is deliberate) | **REVOKE EXECUTE … FROM anon** (keep authenticated/service_role). Aggregates-only + pinned search_path make it low-risk, but no anon journey exists to justify it | **No call site anywhere in app code** `[S: rg get_farmer_trust_signals apps/ — matches only in migration mirrors]`. The trust-signals UI work (WO-A A5) reads via service-role routes. Zero journey impact |
| M-5 | `preserve_profile_phone()` — SECURITY DEFINER, anon+authenticated EXECUTE (R325.2 §1) | **No source in any tracked migration or the 64-file manual corpus** `[S: rg preserve_profile_phone supabase/ — 0 hits]` (Layer-0 unattributed, r324 F-5 class); live as a trigger fn guarding phone consistency | Layer-0 object with no source-of-truth | NEEDS-HUMAN (NH): recover/adopt the live definition into the canonical chain (owner-side source recovery, r324 NH-4), then classify: if it is a trigger function (not client-called), target = revoke EXECUTE from anon+authenticated (triggers run with the table's trigger context, not via role EXECUTE) | Unknown until definition recovered. Presumed trigger (name pattern); no `.rpc('preserve_profile_phone')` call in app code `[S]` — no journey dependency on client EXECUTE |
| M-6 | `claim_pending_refund()`, `get_ledger_imbalance()`, `process_checkout(...)` — SECURITY DEFINER, authenticated EXECUTE (R325.2 §2) | `20260827000001_recreate_claim_pending_refund.sql:41-42` — revoked from PUBLIC+anon, granted to authenticated+service_role. `process_checkout`: `20261021200000_p0_1…sql:197-198` — same pattern. `get_ledger_imbalance` `[U]` — not yet located in corpus (NH: pin exact file before the security WO) | Mixed: grants are deliberate and at least one has a **verified live journey** (below) | `process_checkout`: **keep authenticated EXECUTE** — verified journey: `src/features/checkout/order-persister.ts:51-60` invokes it via `getSupabaseServerClient()` (server-side, user's JWT ⇒ authenticated role; the S-4 IDOR-fix path); the mitigations for R325.3 are PR #148's server-side money recomputation + the B.5 tamper vectors, **not** a grant removal. `get_ledger_imbalance`: no app call site found `[S]` → candidate REVOKE from authenticated (admin/ops view only). `claim_pending_refund`: called from `api/cron/process-refunds/route.ts` `[S]` — check which client that route uses before tightening (cron routes normally use admin/service_role ⇒ candidate REVOKE from authenticated) | Guest checkout uses `process_guest_checkout` via the admin client (`order-persister.ts:81-82`; grant is service_role-only at `20261021200000:340-341` — correctly shaped). No **client-side** (browser) `.rpc(` call exists in any `'use client'` file `[S: loop over all 50+ client components — 0 matches]` — the authenticated EXECUTE surface is exercised only from server code holding user sessions |
| M-7 | 21 RLS-enabled tables with **no policies** (Advisor) | Not re-derived in source this round `[U]` — the no-policy set must be enumerated per table in the security WO | Two possible classes: (i) deny-by-default service-role-only tables (correct), (ii) intended client tables whose policies were never written (availability bug) | Classify each of the 21: service-role-only ⇒ document as intended; client-facing ⇒ design the owner-scoped policy | Known member: **`neighborhood_clusters`** — read client-side by `cart-drawer.tsx:63-65` (`.select('*')`, guest ⇒ anon). If it is deny-by-default for anon, the pod-matching journey is already dead or was relying on the old permissive era. Needs either a public-read policy on non-sensitive columns (name, fuzzy_name_match — no PII) or the server-side move from M-2 option (α) extended to return the matched cluster |
| M-8 | **CRITICAL (R325.3):** live `process_checkout` is the older 10-arg caller-money contract (caller-supplied `p_total_amount`, `p_payment_method`, `p_payment_status`, per-item `price_locked`) — direct authenticated PostgREST tampering can persist underpriced / caller-asserted-state orders | Tracked main still carries the legacy contract (`20261021200000_p0_1…sql` `[S]`, consistent with live). **PR #148** (`fix/wo-f14-checkout-money-trust`, head `78ecda34`) adds `20261106000000_wo_f14_checkout_money_trust.sql` with server-side price/total recomputation, rail-derived status, coupon-reservation validation + regression vectors | Tracked legacy design; fix exists but is unmerged (see §4b disposition, separate deliverable) | PR #148's contract (server-recomputed money) + R325.3 §4 verification vectors (tampered totals rejected; COD cannot assert PAID; RAZORPAY starts PENDING; coupon claim/commit authorized only; atomic rollback) | The checkout journey itself — must be re-tested end-to-end on clean PG17 + staging before any live application. Zero-payload/zero-row probes listed in Part B §B.5 |

**Cross-cutting grant posture (design):** Supabase platform defaults grant table privileges broadly to `anon`/`authenticated` via default privileges; the tracked corpus never issues a table-level REVOKE against them (verified: no `REVOKE … ON TABLE` for farmers/customers/profiles in the 87 files `[S]`). The least-privilege target therefore requires **explicit per-table REVOKEs in a new forward migration** (W-STREAM-1 output), plus `ALTER DEFAULT PRIVILEGES` pinning for future tables — drafted only inside the security WO, not here.

### A.3 New source-level defects found while building this matrix (for NEW_FINDINGS / Chair)

1. **farmers owner-predicate defect** (M-1): `20260807100000:34,39` `USING (auth.uid() = id)` on farmers is an always-false predicate for the owner (farmers.id ≠ auth uid). Correct column: `user_id` (as `20260817000000:96` already does for UPDATE). Latent (all reads are service-role) but the "least-privilege owner access" it claims to provide does not exist.
2. **`get_farmer_trust_signals` anon EXECUTE without a journey** (M-4): `20261024000000:33` grants anon EXECUTE with zero anon consumers.
3. **`get_ledger_imbalance` grant not located in corpus** (M-6): NH — pin source before the security WO.
4. **cart-drawer client-side customers count + neighborhood_clusters read** (M-2/M-7): client-side PII-table dependency (count-only, but a dependency) + a no-policy-table read — both must be re-homed or policy-scoped in the security WO.

---

## Part B — Clean-local-PostgreSQL regression plan (design; execution gated behind WO-0/WO-1 + ENV-1 gates)

**Goal:** prove the canonical chain yields least-privilege behavior and that every legitimate journey still works — before any hosted environment is touched. This is also the falsifier for every disposition in the r324/r324.1 reconciliation (NH-7).

### B.1 Environment

- Disposable local PostgreSQL **17** (docker `postgres:17`, throwaway volume; nothing from Tokyo is copied).
- Role scaffolding mirroring Supabase: `CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;` + an `auth` schema shim: `auth.uid()` / `auth.role()` SQL functions reading `current_setting('request.jwt.claims', true)::jsonb` (the standard local-test pattern; the claims injection point doubles as the test's role-identity switch).
- Apply the **87 canonical root migrations** in filename order; capture every statement result and SQLSTATE. Any failure = a reconciliation-disposition falsified (record, do not patch silently).
- Extensions: `pgcrypto` (`gen_random_uuid`), `vector`, `pg_trgm`, `pg_net` must be creatable locally (per #152 §1; `pg_net` availability on vanilla PG is a known risk — record as environment blocker if absent, do not fake it).

### B.2 Post-build static assertions (machine oracles)

1. `SELECT count(*) FROM pg_tables WHERE schemaname='public' AND rowsecurity=false` → expected 0 (all public tables RLS-enabled).
2. Enumerate `pg_policies` for farmers/customers/profiles; assert the exact expected policy set from Part A targets (names, roles, commands, predicates) — assert **absence** of any policy with `USING true` or `TO public` on PII tables.
3. `has_table_privilege('anon','public.farmers','SELECT')` → **false**; same for profiles. For customers: anon SELECT false; authenticated INSERT/UPDATE/DELETE false.
4. `has_function_privilege('anon','public.get_farmer_trust_signals(uuid)','EXECUTE')` → false; authenticated → true (per M-4 target).
5. No SECURITY DEFINER function in public schema with EXECUTE granted to anon except an explicitly-justified allowlist (expected empty at target state).

### B.3 Role-behavior matrix (positive + negative per discipline: "RLS tests assert denial, not existence")

For each cell: `SET ROLE <role>; SET request.jwt.claims='<jwt>'` (where applicable); execute; assert expected result **and** expected denial.

| Object | anon | authenticated farmer A | authenticated farmer B (cross) | authenticated buyer A | authenticated buyer B (cross) | service_role |
|---|---|---|---|---|---|---|
| farmers SELECT | **deny (0 rows / permission)** | own row via `user_id` (after M-1 fix) | **deny** | **deny** | **deny** | all |
| farmers UPDATE | deny | own row | deny | deny | deny | all |
| customers SELECT | deny (or column-limited count per adjudicated option) | **deny** (farmers are not customers' owners) | deny | own row via `user_id` | **deny** | all |
| customers INSERT/UPDATE/DELETE | deny | deny | deny | deny | deny | all (writes only via routes/triggers) |
| profiles SELECT | deny | own row (`id = auth.uid()`) | deny | own row | deny | all |
| get_farmer_trust_signals | **deny** (M-4 target) | allow (aggregates) | allow | allow | allow | allow |
| process_checkout (post-#148 contract) | deny | server-verified money path only (tamper vectors → SQLSTATE error, atomic rollback) | — | same | — | allow |
| signup (`handle_new_user`) | n/a | trigger inserts profile row despite profiles RLS (SECURITY DEFINER bypass) — positive control | — | same | — | — |

### B.4 Journey tests (app-level, hermetic)

Run the existing os-gateway Jest hermetic suite (66 suites) against a local stack stub configured for the local PG where the suites exercise route handlers with the admin client — plus the two client-journey reproductions:
1. **Guest pod-count journey** (M-2): simulate the cart-drawer calls (anon role): `neighborhood_clusters` read + customers head-count → assert the adjudicated option's expected behavior (α: server route returns integer; β/γ per chosen design). Red-first: under the tightened state WITHOUT the re-home, the count must be observed as 0/degraded (the defect the option fixes).
2. **Storefront farms journey**: `/api/public/farms` (service-role) still returns farm map data after anon farmers grants are revoked (compatibility proof for M-1).

### B.5 Zero-row / zero-payload endpoint probes (R325.1 §6.3 discipline — no data extraction)

Against the local stack with a PostgREST-shaped layer (or the staging deployment when it exists — never Tokyo):
- `GET /rest/v1/farmers` with anon key → expect **permission denied / 0 rows**, response body contains no column names leaking schema (PostgREST error shape only).
- `GET /rest/v1/farmers?select=phone` anon → denied (column-level probing).
- `GET /rest/v1/customers` anon → denied; authenticated buyer A → exactly 1 row (own), never buyer B's id in any response.
- `GET /rest/v1/profiles` anon → denied.
- `POST /rest/v1/rpc/get_farmer_trust_signals` anon → denied (M-4 target); authenticated → aggregate object without PII fields.
- `POST /rest/v1/rpc/process_checkout` with tampered `p_total_amount`/`p_payment_status='PAID'` (COD rail) → SQLSTATE error, zero persisted rows (orders/order_items/coupon_reservations counts unchanged — the R325.3 §4 vectors).
- **All probes assert on counts/status/policy names only — no row contents are ever selected** (same discipline as R325.1).

### B.6 Execution gates and reporting

- Runs only after: WO-0 readiness (#153) + WO-1 v3.1 + Chair approval of this matrix's adjudicated options (M-2 α/β/γ; M-7 classification).
- Output: a machine-readable run log (SQL + result + SQLSTATE per statement), the B.2 assertion transcript, and the B.3/B.4/B.5 matrices with PASS/DENY-PROVEN columns; receipts to #103; artifact durability: repository-tracked (test scripts committed in the security WO, not this design doc).
- Rollback: the entire environment is disposable — `docker volume rm`. Nothing outside the sandbox is touched at any point.

---

## Boundaries honored

Documentation/design only. No live query (Z ran none; all `[L]` claims cite the Chair's already-recorded captures), no grant/policy/migration/config change on any environment, no new project, no spend, no secrets, no merge/readiness transition on any PR. Tokyo remains forensic-only. PR #159/#161/#163 untouched by this artifact.

*Prepared by Z (GLM/Z.ai, implementation seat, session web-11bb209e-6485-4149-82a9-dd7912270ac4), 2026-11-11. Single-seat turn; no shadow subagent invoked (design doc; T3-class content scheduled for adversarial attack by Antigravity per dispatch §4).*
