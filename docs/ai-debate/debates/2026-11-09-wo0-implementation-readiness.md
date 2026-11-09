# WO-0 Implementation-Readiness Package — P0 Trust-Truth containment (design/spec only)

> **Authority:** Chair R318 dispatches — #103/6736529515 (receipt) and #153/6736508185 (bounded work order). One docs-only readiness artifact; the R313 three-round design debate is CLOSED; **implementation is NOT authorized by this artifact**.
> **Adoption baseline:** `main@5715b0e8ff8819f776ccef0d35cb9f57ce3278bb` (PR #155 merged 2026-11-09). All `path:line` citations below are pinned to this SHA; the merge touched only 4 documentation files, so cited `supabase/` and `apps/` sources are byte-identical to the pre-adoption review baseline `a4a0d08ecd253e103c412325aa8a7fe1fc31e8f3` under which the R313 design was verified.
> **Design lineage:** Z r313 Round-3 design closure (#153/6734795054) as adjudicated by Chair R316 (#153/6735483471: direction accepted; two REVISE-BEFORE-DDL conditions; mandatory falsifier suite; human decision register). This package converts that adjudication into one SHA-bound readiness checklist and red-first acceptance specification.
> **Hard stop (R318 §4):** T4 readiness/design artifact only. No application code, SQL, migrations, triggers, grants, RLS, route changes, test-file changes, live DB probes, Supabase project creation, secrets/settings, staging, production, PR merge or deployment. No P0 is closed. Chair review and separate owner authorization are required before any implementation work order.
> **R320 amendment:** applied the focused corrections of Chair R320 (#153/6737011992) — AUD-01 (executable audit-helper ACL via wrapper→DEFINER-impl call path), GUARD-02 (uniform denial policy incl. `postgres`; break-glass = owner-level change control only), KYC-03 (T-CAP-3 gated on #145 + owner decision). Provenance: original `c4ae5fd` → R320 `d5f2709`.
> **R321 amendment (this revision):** applies the focused corrections of Chair R321 (#153/6737551480) — AUD-02: exact call-edge ACL proof, one executable principal per edge (impl EXECUTE granted to the firing-role set — the minimum that makes the positive control real); AUD-03: TEMP/trigger-provenance falsifier (`pg_trigger_depth()` demoted from provenance claim to a depth-0 gate; role forgery blocked by a non-forgeable derivation cross-check; attacker-trigger event-payload fabrication marked an explicit #152-gated residual with stop condition S-5); test precision for T-AUD-6 (native `0A000` trigger-function rejection, internal branch not claimed exercised). Debate stays CLOSED.

**Authorship disclosure (R318 §3):** authored by Z / GLM (proposer seat, session web-11bb209e, disclosed per PROTOCOL §4). Roles that actually ran: Z only. Adversarial shadow: **NOT RUN / UNAVAILABLE** — no synthetic consensus claimed; Chair review is the independent gate. Evidence class of everything below: source-read design (A-Source, pinned), unless explicitly labeled otherwise. Live-catalogue, runtime, staging and real-user claims are deferred to their own proof vehicles (#152; disposable-environment falsifiers §9; owner gates §10).

---

## 1. F-01 — protected verification tuple (canonical inventory)

**Protected facts (the tuple the containment must make non-self-certifiable):**

| # | Fact | Column | Source (pinned, `path:line` @ 5715b0e) | Safe default |
|---|---|---|---|---|
| V-1 | payout KYC status | `farmers.payout_kyc_status` | `supabase/migrations/20260818100002_consolidated_financial_ledgers.sql:12` — `TEXT DEFAULT 'UNVERIFIED'` | `'UNVERIFIED'` |
| V-2 | PAN verification time | `farmers.pan_verified_at` | `supabase/migrations/20260823000000_payouts_and_tax_compliance.sql:9` — `TIMESTAMPTZ` | `NULL` |
| V-3 | farmer verified flag | `farmers.is_verified` | `supabase/migrations/20260730000000_init_schema.sql:59` — `BOOLEAN DEFAULT false` | `false` |
| V-4 | trust score | `farmers.trust_score` | `supabase/migrations/20260730000000_init_schema.sql:60` — `INTEGER DEFAULT 0 CHECK (0..100)` | `0` |

**Adjacent facts, deliberately NOT in the tuple (separated per R318 §2.1):**

| Class | Facts | Source (pinned) | Treatment |
|---|---|---|---|
| Staged payout instruments | `farmers.payout_upi_pending`, `payout_upi_change_requested_at`, `bank_account_number(_encrypted)`, `bank_ifsc(_encrypted)` | `apps/os-gateway/src/app/api/farmer/payout-setup/route.ts:85-112` (write path, ChaCha20-Poly1305 envelopes :95-112 region) | outside F-01 guard; handled by payout-setup rewrite (§8 of Z r313; §6 below) |
| Onboarding markers | `consent_log`, `onboarded_at` | promotion preconditions (see §6) | provenance-protected, not trust facts |
| Identity facts | phone, phone-verification | `#145` identity contract (cross-ref, §10) | phone-verification capability writes exactly one fact (§5) |
| **Ghost column** | `farmers.kyc_status` | selected by `apps/os-gateway/src/app/api/farmer/payout-setup/route.ts:80`, gated `:81`, but **absent from canonical farmers DDL** (init_schema has no such column; consolidated ledgers add only `payout_kyc_status`) | **#152-GATED uncertainty (explicit):** if live has no such column → every payout-setup write fails as `undefined column` → route is de-facto always-403; if live has it (out-of-band) → `:81` compares against it and `:85` self-certifies `payout_kyc_status='VERIFIED'`. The implementation removes the write under BOTH branches; the always-403 vs self-certify question is settled only by #152 live catalogue evidence. No assertion here may be upgraded by prose. |

**Guard surface:** trigger `farmers_trust_guard` — `BEFORE INSERT OR UPDATE` on `public.farmers`, keyed on `current_user` (matrix §2): UPDATE touching any tuple column (V-1..V-4) by **any role outside the per-fact capability functions** (which run as their DEFINER owner context) → `RAISE` (fail-closed). This deliberately includes direct `service_role` **and** direct `postgres` statements — there is no runtime role exception (R320-GUARD-02). The only break-glass is **owner-level change control** (ALTER TRIGGER … DISABLE / owner DDL, recorded in the work order/audit trail when used); superuser ability to do that is a platform residual, never an ordinary UPDATE passing the guard. INSERT carrying non-default tuple values by non-authority → coerce to the safe defaults above + audit row (§3). Seeds such as `is_verified: false` in the OTP flow (`apps/os-gateway/src/app/api/auth/otp/verify/route.ts:94-96`) become no-ops under coercion (identical to default), so signup does not break.

## 2. Trigger caller-context specification (R316 REVISE-BEFORE-DDL #1)

**Specification:** `farmers_trust_guard` and `profiles_role_guard` (§5) are declared `SECURITY INVOKER` with `SET search_path = pg_catalog, public` and fully schema-qualified names. Caller identity is read **only** from database-observed context — `current_user` (the effective role after `SET ROLE`), never from `auth.uid()` alone and never from any client-supplied payload. `auth.uid()` is used, where needed, solely as a subject identifier, not as a privilege proof.

**Expected `current_user` matrix (each row is a falsifier target — §9 T-CX-\*, to be demonstrated on the actual PostgREST/pooler path, not assumed):**

| Execution context | `current_user` seen by an INVOKER trigger on the firing statement | `session_user` | `auth.uid()` |
|---|---|---|---|
| Direct SQL (SQL editor / psql) | `postgres` (or connecting login role) | same | NULL |
| Data API, anon key, no JWT | `anon` | `authenticator` | NULL |
| Data API, user JWT | `authenticated` | `authenticator` | user UUID |
| Data API, service key | `service_role` | `authenticator` | NULL |
| Statement inside a `SECURITY DEFINER` capability owned by `verification_admin` | `verification_admin` | `authenticator` | per JWT, if any |
| Statement inside `handle_new_user` (DEFINER, owned by `role_admin`, fired by the auth service on `auth.users`) | `role_admin` | `supabase_auth_admin` (platform role; to be observed, not assumed) | NULL |

**Known platform caveat to falsify, not assume:** PostgREST connects as `authenticator` and issues `SET LOCAL ROLE <jwt-role>`; under transaction-pooled connections `SET LOCAL` is scoped to the transaction. The guard therefore observes the switched role, not `authenticator` — this is precisely test T-CX-2 (§9). Supavisor session-mode vs transaction-mode differences and any statement cache reuse are part of T-CX-3. If the observed matrix differs from the table on the actual platform, the design's role keys are re-derived before any DDL — stop condition S-2 (§11).

## 3. Audit write path (R316 REVISE-BEFORE-DDL #2)

**Call-edge ACL proof (R321-AUD-02 corrected — one executable principal per edge):** PostgreSQL object privileges bind to **roles**, not trigger objects; an INVOKER trigger runs as the role that queued the trigger event (trigger-definition semantics); and a nested function call made from that INVOKER body is an ordinary function call — its EXECUTE privilege is checked against the *effective caller at that instant*, before any SECURITY DEFINER switch on the callee. Two further PostgreSQL facts fix the design: (i) a firing role invokes an attached trigger function through the trigger machinery **without an ordinary-function EXECUTE check** — the firing role need not be able to call the trigger function directly (indeed it cannot: `RETURNS trigger` functions are natively rejected outside trigger context, SQLSTATE `0A000`, before the body executes — T-AUD-6); (ii) `EXECUTE` is exactly the privilege that gates function calls (ddl-priv). The three-layer path therefore requires exactly one callable-surface grant — on the impl, to the roles that legitimately fire the guard:

| Edge | Caller (effective principal) | Callee | `current_user` inside callee | Privilege required on callee | Grant | Direct invocation by app roles |
|---|---|---|---|---|---|---|
| 1. firing DML role → attached wrapper | the DML role that queued the trigger event (matrix §2 rows 1-6) | `farmers_trust_guard()` / `profiles_role_guard()` — `SECURITY INVOKER`, attached to the table | the queuing role (matrix §2) | **none** — trigger-machinery invocation, not an ordinary call | none needed; `REVOKE ALL … FROM PUBLIC` anyway (dead privilege) | natively rejected: `0A000` `trigger functions can only be called as triggers`, raised before the body executes (T-AUD-6 pins observed behavior); internal `pg_trigger_depth() = 0` check retained as backstop only |
| 2. wrapper → impl | the firing role's invoker context (edge-1 `current_user`) — **the EXECUTE check lands here, before the callee's DEFINER switch** | `farmers_trust_guard_impl(observed_role, …)` / `profiles_role_guard_impl(observed_role, …)` — `SECURITY DEFINER`, owner `verification_admin`, fixed `search_path` | `verification_admin` | `EXECUTE` against the invoker context | `REVOKE ALL ON FUNCTION … FROM PUBLIC` (functions default to `GRANT EXECUTE TO PUBLIC`), then **`GRANT EXECUTE` to exactly the firing-role set**: farmers impl → `anon`, `authenticated`, `service_role`, `verification_admin`; profiles impl → the same **plus `role_admin`** (`handle_new_user` seeding context, matrix §2 row 6) | callable by grant — but a direct depth-0 call (RPC/top-level SQL) is rejected by the impl's internal `pg_trigger_depth() >= 1` gate (T-AUD-9); superusers bypass the privilege check (platform residual, unchanged); `authenticator`/unknown roles fail closed (no grant, or matrix cross-check rejection) |
| 3. impl → audit helper | `verification_admin` (impl's DEFINER context) | `verification_audit_write(...)` — `SECURITY DEFINER`, owner `verification_admin`, fixed `search_path` | `verification_admin` | `EXECUTE` against `verification_admin` | `REVOKE … FROM PUBLIC`; grant to `verification_admin` only — **no** grants to `anon`/`authenticated`/`service_role`/`postgres` (R320 shape, unchanged) | privilege-denied (`has_function_privilege` = false; T-AUD-5) — app roles have no path to this edge; their chain dead-ends at the impl's depth gate — non-forgeable |
| 4. owner/capability → capability functions | per the §4/§5 owner decisions | capability functions — `SECURITY DEFINER`, owner `verification_admin`/`role_admin` | the capability owner | `EXECUTE` per §4 (phone capability ships with none) | granted only by explicit owner decision | privilege-gated per §4; their tuple writes fire edge 1 and are allowed by the impl as capability-owner context |

No table-level grants are introduced by any edge: the audit INSERT happens inside the helper's owner context only, and tuple coercion happens by `NEW` mutation in the BEFORE-trigger frame (executor-applied to the caller's own statement — no separate write privilege). Every listed EXECUTE grant is a callable surface on a function whose body is hardened below; none is a grant on data.

**Layer responsibilities (restated for the edge table):** the wrapper captures `observed_role` from its INVOKER `current_user` and performs no writes; the impl enforces (tuple-check / RAISE / coerce) and performs the provenance cross-check before calling the helper; the helper is the only writer of `public.verification_audit`. No broad audit-table INSERT/UPDATE grants (R316 prohibition).

**Why the invoker context survives:** the wrapper reads the real effective role before any DEFINER switch; the impl/helper run as `verification_admin` and cannot re-derive the invoker themselves, so `observed_role` arrives as a parameter computed by the INVOKER layer from database-observed `current_user` — never from a client payload. **Forgery analysis (R321-corrected — no overclaims):**

(a) **audit helper:** app roles hold no EXECUTE — a direct call is privilege-denied (`has_function_privilege` false); the impl→helper edge runs only in `verification_admin` context. Non-forgeable.
(b) **wrapper:** a trigger-returning function invoked outside trigger context is rejected natively by PostgreSQL (`0A000`, before the body executes — T-AUD-6); the internal `pg_trigger_depth()` check is a backstop, not the control, and is never claimed as exercised for this vector.
(c) **impl, depth-0 vectors (RPC / top-level SQL):** rejected by the impl's internal `pg_trigger_depth() >= 1` gate (T-AUD-9). `pg_trigger_depth()` reports only the current trigger nesting level (functions-info) — it identifies no trigger — so it is **not** treated as provenance authentication anywhere in this design; it merely closes every depth-0 call path.
(d) **impl, role forgery at depth ≥ 1:** an attacker-owned trigger context can reach depth ≥ 1 (see (e)), so the impl does not rely on depth as provenance: it validates the wrapper-passed `observed_role` against its **own** observations — the `(observed_role, session_user, JWT role)` triple must match one of the matrix §2 rows (`session_user` self-observed, JWT self-read via `current_setting('request.jwt.claims', true)`; a caller-supplied `session_user` parameter is advisory and is ignored in favor of self-observation). A forged `observed_role` inconsistent with the caller's true session context is structurally rejected (T-AUD-7). Non-forgeable — the expected triple is derived inside the DEFINER context from self-observable state, never from caller arguments.
(e) **impl, event-payload fabrication at depth ≥ 1 — RESIDUAL, honestly unresolved (R321-AUD-03):** with the edge-2 grant in place, a caller who can create their own trigger (requires `TEMPORARY` on the database or `CREATE` on some schema; vanilla PostgreSQL default privileges grant CONNECT **and TEMPORARY** to PUBLIC on databases unless revoked — whether the Supabase platform database revokes either is a live-catalogue fact) can invoke the impl with their **true** session triple and fabricated event arguments (subject id, old/new snapshot). The matrix cross-check cannot reject this — the triple is genuine — and no PostgreSQL mechanism exposes the calling trigger's identity to a nested function. Disposition: the threat is marked **UNRESOLVED and #152-gated**; T-AUD-8 demonstrates and bounds it in the disposable environment (TEMP granted worst-case) and records the `has_database_privilege(…, 'TEMP')` + schema-`CREATE` inventory there; the live inventory is #152 evidence; stop condition **S-5** forbids shipping the edge-2 grant on the assumption of the vector's absence. Scope of the residual: fabricated audit-event rows under the attacker's true role in an append-only table — no tuple write, no privilege change, no forgeable role attribution.
(f) **audit table:** no INSERT/UPDATE/DELETE grants to app roles (T-AUD-1/2); the helper is the only writer (owner context).
(g) **capability paths:** originate inside `verification_admin`/`role_admin`-owned DEFINER code whose parameters are code-controlled (§4/§5).

ACL proof is asserted by the T-AUD rows in §9.

**Provenance (no freely caller-supplied actor ID):** each row records (a) `observed_role` — the `current_user` captured by the INVOKER wrapper at statement time and passed as a parameter (database-observed, not client-supplied; validated per ACL design above); (b) `session_user` — self-observed by the helper, never taken from a parameter; (c) `jwt_claims` — self-read by the helper via `current_setting('request.jwt.claims', true)` when present; (d) event kind, subject id, old/new tuple snapshot, statement timestamp. Parameters duplicating self-observable facts are advisory only and are cross-checked where possible.

**Transaction behavior (specified honestly):** PostgreSQL has no autonomous transactions. Coercion events (INSERT path) and capability transitions commit with the caller's transaction — correct, since the coerced write and its audit record must be atomic. **Denied** UPDATE attempts abort the whole transaction via `RAISE`, so no in-transaction audit row can survive them by design; denial evidence is instead (i) the structured `SQLERRM` payload carried in the raised exception (observed role, protected column, SQLSTATE `P0001`-family), captured by SQLSTATE/body tests (§9 T-DN-\*) and (ii) platform DB logs. This is a design property, not a gap to paper over.

**Append-only guarantees to test:** application roles (`anon`, `authenticated`, `service_role`) can neither INSERT rows into `verification_audit` (no table grants — T-AUD-1) nor UPDATE/DELETE existing rows (no grants — T-AUD-2, `has_table_privilege` = false for all three); they hold EXECUTE on the impl by design (R321 edge 2) but reach no writable surface with it (depth gate + matrix cross-check + helper privilege denial), and `has_function_privilege` = false on the audit helper for all three (T-AUD-5). Platform superusers (`postgres`, `supabase_admin`) can always write and can disable triggers — recorded as a platform residual addressed by owner change control, not a controllable runtime property. **Failure behavior (explicit, R320 item (v)):** audit-write failure inside a legitimate coercion RAISEs (fail-closed, loud) — onboarding can never *silently* break or silently skip its audit record; the failure surfaces as a structured SQLSTATE with the guard context.

## 4. KYC VERIFIED authority — NEEDS-HUMAN, with database boundary requirements

`VERIFIED` (V-1), PAN verification (V-2) and phone-verification semantics remain **unreachable** until the owner decides who may authorize them (R316 disposition; human decision register §10). DDL must not ship with `EXECUTE` on the KYC/PAN capabilities granted to the broad `service_role` credential: a route-level check is not a database boundary. The implementation-ready shape (owner chooses among): (a) an authenticated reviewer identity/role checked **inside** the capability (role membership test on `current_user`/JWT claims), or (b) a separately controlled operator credential (dedicated login role) as the only EXECUTE grantee. `phone_verification_complete` may ship gated to the OTP flow's own single-fact scope (§5), since #145 defines its semantics; whether that is already the owner's intent is itself a register question (§10, item 1 wording).

## 5. F-03 — role guard specification

**Replacement of the legacy trigger** `preserve_profile_role` (`supabase/migrations/20260818100005_consolidated_triggers.sql:65-86`), whose defects are pinned verbatim: BEFORE UPDATE OF role only (:81-84 — INSERT unguarded); skip when `auth.uid() IS NULL` (:68 — service-role path exempt); missing-profile subquery returns NULL → inequality NULL → no RAISE (fail-open, :69-70); SECURITY DEFINER (:75) replaces caller context. The `USING(true)` profiles policy (`supabase/migrations/20260730000000_init_schema.sql:39`) additionally lets any role with row access attempt role INSERTs.

**New guard:** `profiles_role_guard` — `BEFORE INSERT OR UPDATE OF role ON public.profiles`, `SECURITY INVOKER`, `SET search_path = pg_catalog, public`, using the same three-layer call path and edge ACL as §3 (INVOKER wrapper captures `current_user`; `verification_admin`-owned DEFINER impl enforces and audits; impl EXECUTE granted to the firing roles `anon`/`authenticated`/`service_role` **plus `role_admin`** for the `handle_new_user` seeding context, helper EXECUTE to `verification_admin` only — direct app-role invocation of either dead-ends at the privilege check (helper) or the impl depth gate):

- **INSERT:** if `NEW.role <> 'customer'` and `current_user` is not in the role-administration context → coerce `NEW.role := 'customer'` + audit row (closes the INSERT path; the legitimate `handle_new_user` seeding runs as its DEFINER owner `role_admin` and is allowed — matrix §2, test T-RG-4).
- **UPDATE:** if `NEW.role IS DISTINCT FROM OLD.role` and `current_user` not in the role-administration context → `RAISE` (fail-closed; no NULL fail-open is constructible — the guard keys on the effective role, not on a nullable subquery).
- **Ownership/grants:** `role_admin` — dedicated NOLOGIN role — owns `profiles_role_guard`, `handle_new_user`, and `promote_to_farmer`. `REVOKE ALL ON FUNCTION ... FROM PUBLIC/anon/authenticated`; EXECUTE only on the trigger-attached paths; `promote_to_farmer` (SECURITY DEFINER, owner `role_admin`) is the single promotion capability, EXECUTE per the KYC-authority decision shape (§4) — not blanket `service_role` until the owner decides.

**Single promotion capability** `promote_to_farmer(p_profile_id)`: hard preconditions, each independently testable — `profiles.role = 'customer'` (no downgrade), farmers row exists, `consent_log` entry present, `onboarded_at` non-null; writes role='farmer' + audit row; fails closed on every missing precondition. M1/M2 remain NEEDS-HUMAN (§6).

**Route-layer sync (implementation-phase, listed so the guard never ships alone):** OTP/verify stops accepting a body `role` (`apps/os-gateway/src/app/api/auth/otp/verify/route.ts:12`), stops overwriting `profiles.role` on every verify (:110-115) and drops the `NODE_ENV=development` role bypass (:116-123); profiles upsert becomes insert-if-absent-only. Shipping the trigger without this sync fails today's traffic loudly — that is the intended red-first baseline, sequenced in one implementation work order, never split.

## 6. Farmer promotion & provenance

M1 (first verified phone login grants farmer) vs M2 (verified onboarding promotion) stays **NEEDS-HUMAN**; the DB safe default `customer` is the conservative baseline under both. `consent_log` and `onboarded_at` must be established as trusted evidence, not caller-forgeable flags: at implementation time each precondition is pinned to its actual write path (who can set it, under which role) and, if any path allows `authenticated` self-writes, that fact is escalated back to the Chair before the promotion capability relies on it. No operator choice is made on the owner's behalf.

## 7. F-02 — source census (UNVERIFIED; separate evidence work order)

The reported count **115 stays UNVERIFIED** and must not be cited as verified count or live grant state. The separate deliverable (awaits its own Chair dispatch; not authorized here): `scripts/audit_rls_census.py` — deterministic (fixed traversal order, `\n` normalization, byte-level tokenizer, multi-line `CREATE POLICY` support, locale-independent sort), emitting canonical JSON + SHA-256; partitioning canonical / out-of-band / never-applied; falsifier: byte-identical output across two clean checkouts. Live catalog truth belongs to **#152 only**.

## 8. Trace quarantine — design accepted, runtime proofs deferred

Uniform 410 / `no-store` / sentinel contract and the exact proxy deny-before-public-allowlist ordering are accepted design (R316). Cache/CDN purge behavior and deployed-route behavior are **deployment-time/runtime proofs**, not source-level passes; they enter the acceptance matrix (§9, T-TR-\*) as environment-gated cases and cannot be marked green from source reading.

## 9. Red-first acceptance matrix (specification only — NOT executed in this dispatch)

Runs on disposable PostgreSQL 17 / Supabase-compatible environments, pristine vs fixed, with commit SHA, migration chain, environment, fixture IDs, commands, exit codes, and privileged independent row-state observation (a `postgres`-role observer reading row state directly — never the application's own read path). Every case below must be RED on pristine (or documented #152-gated where the live question precedes it) and GREEN only after the containment DDL, under the actual PostgREST role-switch/pooler path.

| ID | Case | Expected |
|---|---|---|
| T-CX-1 | Direct SQL tuple UPDATE as `postgres` | **denied** while the guard is enabled (uniform policy per R320-GUARD-02; the only break-glass is owner-level `ALTER TRIGGER … DISABLE`/owner DDL under change control — a platform residual, recorded, not a runtime path) |
| T-CX-2 | Data-API `authenticated` UPDATE of each V-1..V-4 | denied; SQLSTATE/body captured; role observed = `authenticated` |
| T-CX-3 | Same under transaction-pooled and session-mode pooler | identical denial and identical observed role |
| T-CX-4 | Data-API `service_role` direct tuple UPDATE | denied (fail-closed vs service key) |
| T-CX-5 | `anon`/`authenticated`/`service_role` INSERT with non-default tuple values | coerced to safe defaults; audit row present with observed role |
| T-CAP-1 | `kyc_transition` (once owner-defined) writes only its transition | allowed; any other tuple column untouched |
| T-CAP-2 | `pan_verification_apply` writes only V-2 | allowed; V-1/V-3/V-4 untouched |
| T-CAP-3 | `phone_verification_complete` writes only the #145 phone fact | **GATED — not a positive control yet:** allowed only after (a) the owner decision on phone-verification authority (§10 item 1) and (b) reconciliation against the #145 identity contract; until both, the capability ships **unreachable** (no EXECUTE granted) and the test asserts denial. Never treated as self-authorizing |
| T-AUD-1 | App-role direct INSERT into `verification_audit` | denied (no table grants) |
| T-AUD-2 | App-role UPDATE/DELETE of audit rows | denied; `has_table_privilege` false for all three roles |
| T-AUD-3 | Audit provenance records observed role/session_user/JWT independent of any parameter | verified by row inspection |
| T-AUD-4 | Legitimate `anon`/`authenticated`/`service_role` INSERT coercion via the firing guard | succeeds; audit row written through wrapper→impl→helper (executable under the R321 edge-2 grant: the invoker-context EXECUTE check on the impl passes for the firing role) |
| T-AUD-5 | Direct invocation of the audit helper by app roles (RPC or SQL) | privilege-denied — no EXECUTE on the helper; `has_function_privilege` = false (non-forgeable; no call path reaches this edge) |
| T-AUD-6 | Direct top-level call of the INVOKER wrapper by an app role | **native PostgreSQL rejection**: SQLSTATE `0A000`, `trigger functions can only be called as triggers`, raised before the body executes — no audit row, no side effects; the wrapper's internal `pg_trigger_depth()` branch is NOT exercised by this vector and no test claims it was |
| T-AUD-7 | Forged role attribution at depth ≥ 1 (T-AUD-8 vector): forged `observed_role` inconsistent with the caller's self-observed `(session_user, JWT)` context | rejected by the impl's matrix-consistency cross-check (§3(d)); no audit row with a forged role is constructible |
| T-AUD-8 | **TEMP/attacker-trigger falsifier (R321-AUD-03; disposable env only, TEMP explicitly granted = worst case):** attacker creates a temp table + own trigger function invoking the impl directly at `pg_trigger_depth() ≥ 1` | (i) forged `observed_role` → rejected by the matrix cross-check; (ii) true-role call with fabricated event payload → **row is written** — residual demonstrated and bounded (fabricated audit event under the attacker's true role; append-only table; no tuple or privilege change); (iii) `has_database_privilege(role, current_database(), 'TEMP')` inventory for the three roles + schema-`CREATE` check recorded in the run log. **Residual demonstration — not a red/green control**; live-platform TEMP state is a #152-gated fact (S-5) |
| T-AUD-9 | Direct depth-0 invocation of the impl by an app role (RPC or top-level SQL) | rejected by the impl's internal `pg_trigger_depth() >= 1` gate with structured SQLERRM; no audit row |
| T-RG-1 | `authenticated` INSERT profile with `role='admin'` | coerced to `customer` + audit |
| T-RG-2 | `service_role` UPDATE `profiles.role` | denied |
| T-RG-3 | UPDATE role via legacy NULL-profile path (guard's fail-open probe) | denied (no NULL path exists) |
| T-RG-4 | `handle_new_user` seeding (auth-service insert) | seeds `customer` as `role_admin` context; allowed |
| T-RG-5 | `promote_to_farmer` missing any one precondition | fails; SQLSTATE captured |
| T-RG-6 | `promote_to_farmer` all preconditions, owner-approved path | succeeds; audit row; role='farmer' |
| T-OB-1 | OTP verify end-to-end (route-path test) | farmers row created; tuple all safe defaults; no role write on verify |
| T-OB-2 | payout-setup write path (both §1 ghost-column branches) | no verification-fact write; staged instruments only |
| T-TR-1 | Deployed route trace/QR response | 410 + `no-store` + sentinel (runtime-gated) |
| T-TR-2 | Proxy ordering deny-before-public-allowlist | denies leak paths (runtime-gated) |
| T-PC-* | Positive controls (legitimate onboarding, capability transitions, promotion success) | succeed — proving the suite can pass, not only fail |

**False-green risk (explicit):** any case whose assertion is derived from the same code path it tests (self-verification) is invalid; row-state assertions must come from the privileged observer. #152-gated baselines (§1 ghost column) are recorded as such, never silently resolved.

## 10. Dependencies, gates, and the human decision register

**Dependency map:** every trigger/capability DDL assumption → #152 live-catalogue reconciliation (queued read-only instruction #152/6736518948; starts only after this package is delivered and Chair-reviewed); phone-fact semantics → #145 identity contract; failure-register integration → #147 (R299 Phase 0/1 + R301 baseline; no audit restart); route sync list → §5 paths; adoption-baseline policy → `docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md` (control register: the guards are POLICY-then-AUTOMATED once shipped; until then MANUAL-NOT-ENFORCED).

**Human decision register (owner only, no AI consensus):**
1. Who may authorize KYC VERIFIED / PAN / phone-verification semantics (and the DB boundary shape, §4).
2. M1 vs M2 farmer promotion (§6).
3. Long-term public QR/trace disclosure policy (§8).
4. Approval for any #152 live-catalogue/staging action and costs.
5. Owner-side pause/serialization of overlapping scheduled proposer runs during T4 turns.

## 11. Falsifiers, residual uncertainty, stop conditions, rollback

- **Falsifiers:** the matrix of §9; plus this artifact itself is falsifiable — any `path:line` citation that fails at `5715b0e` voids the affected section pending correction.
- **Residual uncertainty:** #152 ghost-column branch (§1); actual pooler `current_user` behavior (§2, T-CX-3); platform superuser write access to audit (§3); attacker-trigger event-payload fabrication when TEMP/schema-CREATE is available to app roles (§3(e), T-AUD-8) — live availability #152-gated; deployed cache/CDN purge (§8); all NEEDS-HUMAN items (§10).
- **Stop conditions:** S-1 — #152 evidence contradicts any pinned DDL assumption → stop, re-derive, re-dispatch. S-2 — observed `current_user` matrix differs from §2 on the actual platform → stop before DDL. S-3 — any red-first case unexpectedly GREEN on pristine → stop; the guard is redundant or the test is self-verifying. S-4 — owner decision missing on a §10 item that the DDL depends on → that capability ships unreachable, never guessed. S-5 — #152 evidence shows `TEMPORARY` or schema-`CREATE` available to app roles on the live platform → the T-AUD-8(ii) payload-fabrication residual is ACTIVE; the audit write path (and the edge-2 EXECUTE grant it requires) ships only after the owner accepts the bounded residual or mandates a redesign — never on the assumption of the vector's absence (R321-AUD-03).
- **Rollback/forward-fix:** the implementation work order ships as forward-only migrations per repo non-negotiable #5; each DDL step carries its own revert note; audit rows are never rolled back (append-only evidence).

---

*End of readiness package. Implementation work order: not granted. Next per R321: Chair re-verification of this amendment; then the read-only #152 migration reconciliation (no concurrency under the same proposer seat).*
