# SHADOW-M1 Report — Cross-model adversarial challenge (WO-BF-001 Phase-0 correction round r1)

- **Challenger:** SHADOW-M1 (Claude Opus), 2026-11-06
- **Scope:** attack the chair's correction-round claims C1–C6 using only local evidence (repo refs + clone-test artifacts). No network, no prod access, no repo writes.
- **Method note:** all `file:line` citations for repo files are given against the named git ref (`git show <ref>:<path>`); artifact citations point at the local JSON/SQL files listed in the brief.

## Verdict table

| Claim | Verdict | One-line reason |
|---|---|---|
| C1 — `farmers_update_self` survives the #143 chain | **HELD** | pr143 `20260817000000:97-102` drops-and-recreates the exact claimed policy; exhaustive grep shows no later drop (no `DROP POLICY` on farmers after it, no `DROP TABLE farmers`, no catalog-driven farmers sweep — the only one targets `family_members`, `20260814000005:33-44`). |
| C2 — settle locks only payouts; KYC read unlocked; race open; release-time read same pattern | **HELD** | `settle_fn.sql:169-171` (FOR UPDATE on payouts only) + `:202-205` (plain SELECT on farmers); `pr142:20261104000000:145-148` release-time KYC read is also a plain SELECT; revoker `verify_farmer_payout_kyc` (`20261104000003:93-101`) touches no payouts row; no SERIALIZABLE/advisory-lock/other serialization anywhere. |
| C3 — clone S1/S2/S3 faithful | **HELD** (two minor caveats, M-EXTRA-1/2, neither outcome-changing) | `settle_fn.sql` is byte-identical to `pr142:20261104000002` (diff: IDENTICAL); the only omitted prod trigger on farmers is a timestamp trigger (and live prod has **zero** farmers triggers, live-probe2 `farmers_triggers: []`); payouts deliberately has no trigger (`20260911000000:30-31`); S1/S2 interleaves are fair and outcome-proven; cron single-flight (Redis `withCronLock`) cannot serialize a different actor (the KYC workflow RPC). |
| C4 — `process_checkout` money trust gap on main | **HELD** | All four attack angles fail: no trigger/CHECK recomputes prices (4 orders triggers, all timestamps/audit); no later migration revokes from authenticated (last word is `20261021200000:197-198`; config.toml exposes `public`); idempotency is keyed-optional and doesn't gate fabrication; downstream money movement trusts `total_amount`/`price_locked` verbatim (webhook ESCROW_HOLD, `release_escrow_for_order`, COD hold, admin payout review). Clone F14 reproduces end-to-end. |
| C5 — `orders.farmer_id` never populated; farmer-read policy vacuous for real orders | **HELD** | Exhaustive multi-ref grep finds **zero** writers of `orders.farmer_id` (only readers: trust-signals counts); both policy disjuncts key on `orders.farmer_id` (`20260814000005:66-78`, pr143); the RLS test pre-fills it (`.agents/evals/.../test_family_member_rls.py:163-170`); per-farmer payout aggregation is designed multi-farmer (`20260912000000:268-274` + composite-unique comment). |
| C6 — farmers census (36/36/36/35/0×4) | **HELD** (with noted unverifiable externals) | Artifacts match the claimed numbers exactly and are mutually consistent (`f02_census.json`, `f02_census2.json`); every counted column exists in the recorded live schema (live-probe.json `farmers_columns`, 36 cols); the probe channel demonstrably records 400s, so `http:200` implies the columns resolved. Caveats: artifacts record no SQL/timestamp; `phone`/`name` are NOT NULL so 36/36 is structurally trivial; the full column census lives in live-probe.json, not live-probe2/3 as briefed (M-EXTRA-4). |

---

## Per-claim analysis

### C1 — `farmers_update_self` survives PR #143

**Verification performed:**
1. `git show pr143:supabase/migrations/20260817000000_security_advisor_hardening.sql` lines 92-102: inside the `IF EXISTS (... table_name = 'farmers')` guard, the file executes `DROP POLICY IF EXISTS "Enable insert for all"`, `DROP POLICY IF EXISTS "Enable update for self"`, **and** `DROP POLICY IF EXISTS "farmers_update_self"` (line 97), then `CREATE POLICY "farmers_update_self" ON public.farmers FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)` (lines 98-102) — the exact definition claimed.
2. The farmers table exists long before this migration (`20260730000000_init_schema.sql:44` `CREATE TABLE IF NOT EXISTS farmers`, RLS enabled at `:70`), so the `IF EXISTS` guard passes on both clean installs and prod.
3. Later drops search — `git grep -n "farmers_update_self" pr143 -- supabase/migrations/` returns only the 3 hits inside the hardening file itself (comment 95, DROP 97, CREATE 98). `git grep "DROP POLICY" pr143 | grep -i farmers` shows nothing on farmers after 20260817000000 (the 20261023000000 hit is `product_variants`). No `DROP TABLE farmers` anywhere. The only catalog-driven "retire every policy" DO block targets `family_members` (`20260814000005:33-44`), not farmers.
4. `git diff origin/main..pr143 -- .../20260817000000...` confirms the r241 repair adds exactly the `DROP POLICY IF EXISTS "farmers_update_self"` line (+11 similar DROP guards for other tables) — i.e., without #143 the unguarded CREATE would abort on prod where the policy already exists.
5. Corroboration from live evidence: `r182-work/evidence/live-probe2.json` → `farmers_policy_exprs` already lists `farmers_update_self` UPDATE `(auth.uid() = user_id)` TO authenticated in prod today.

**Attack attempts that failed to refute:** I looked for (a) a later `ALTER TABLE farmers` that could drop policies — the only one (`20260818100000:51-58`) adds columns; (b) a second UPDATE policy that could conflict — none created on farmers after the hardening; (c) the consolidated RLS file redefining it — `20260818100003` never touches farmers policies.

**Verdict: HELD.** The policy survives the #143 chain; the prior Phase-0 "user_id-space PATCH path dies after #143" line is wrong, exactly as the chair states.

### C2 — settle/release KYC reads are unlocked; the race is open

**Settle boundary (`pr142:20261104000002`, byte-verified via the clone extract):**
- Lock: `settle_fn.sql:169-171` — `SELECT * INTO v_payout FROM public.payouts WHERE id = p_payout_id FOR UPDATE` (payouts row only).
- Gate 3b: `settle_fn.sql:202-205` — `SELECT f.payout_kyc_status INTO v_kyc_status FROM public.farmers f WHERE f.id = v_payout.farmer_id;` — **plain SELECT, no FOR SHARE/UPDATE**. Under READ COMMITTED this reads the last *committed* version and takes no lock, so a revocation that commits after this read and before the settle commit does not abort or block the settle decision.
- The only later farmers lock in the function is the `cumulative_turnover` UPDATE (Branches A/D/B at `:235-237`, `:278-280`, `:290-292`) — which is *after* the KYC decision and does not re-check it.

**Release boundary (`pr142:20261104000000_wo_e_payout_kyc_use_time_gate.sql`):**
- Orders row locked FOR UPDATE at `:50-52`; escrow hold flip at `:93-99`.
- KYC read at `:145-148` — `SELECT f.payout_kyc_status INTO v_kyc_status FROM public.farmers f WHERE f.id = v_farmer_id;` — **same plain-SELECT pattern**. Answer to the chair's question: yes.
- The per-farmer aggregation `:118-126` (`SUM(oi.quantity * oi.price_locked)` joined through products) also takes no locks on order_items/products.

**Revocation actor:** `pr142:20261104000003_wo_e_kyc_verification_workflow.sql:59-108` — `verify_farmer_payout_kyc()` inserts an audit row and `UPDATE public.farmers SET payout_kyc_status = p_decision` (`:100-103`). It **never touches payouts**, so there is no lock ordering that would serialize it against the settle.

**Attack attempts that failed to refute (searched for anything that closes the race outside these files):**
- Isolation level: no migration sets `default_transaction_isolation` or `SERIALIZABLE` (`git grep` over pr142 supabase/: zero hits); the clone's `postgresql.conf` has the default commented (`#default_transaction_isolation = 'read committed'`), matching Postgres/Supabase defaults.
- Advisory locks: `git grep pg_advisory pr142 -- supabase/` → zero hits.
- Cron single-flight: `apps/os-gateway/src/app/api/cron/payout/route.ts` (pr142) wraps the drain in `withCronLock("cron:payout", 360s)` — a Redis `SET NX EX` lock (`src/lib/cron/with-cron-lock.ts`). This serializes cron-vs-cron only; the revoker (`verify_farmer_payout_kyc`, service-role/owner-gated RPC) is a **different actor** and is not party to that lock. Single-flight therefore cannot close a settle-vs-revocation race.
- The claim RPC (`20261104000002:85-94`) joins farmers with `FOR UPDATE OF p SKIP LOCKED` — locks payouts only, no farmers lock at claim time either.

**Verdict: HELD.** The prior Phase-0 "FALSIFIED: KYC revocation race" was indeed an over-claim; on the code as written the race is open at the settle boundary (and, with lower stakes, at the release boundary — see M-EXTRA-2 for the release-side consequence chain).

### C3 — clone-test fidelity attack

**(a) Byte-faithfulness — CONFIRMED.** `diff /tmp/pr142_boundary.sql /home/z/my-project/r183-work/clone/settle_fn.sql` → **IDENTICAL** (344 lines; the extract is the whole migration file). The harness (`r183_clone_tests.py:48-51`) then slices `CREATE OR REPLACE FUNCTION public.settle_payout_tcs(` … first `\n$$;` — I checked the slicing: the only column-0 `$$;` between the function start (`:115`) and its end (`:312`) is the terminator itself, so the installed function body is byte-exact. Same for checkout: `diff` of `checkout_fn.sql` vs `origin/main:20261021200000` → **IDENTICAL** (502 lines; extraction `:64-68` includes the REVOKE/GRANT tail).

**(b) Minimal-schema omissions — none that change the race.**
- Triggers: the repo chain's only farmers trigger is `trg_farmers_updated_at` (`20260818100005:18`), a BEFORE-UPDATE timestamp stamp — cannot alter the race outcome. payouts has **no trigger by explicit design** (`20260911000000:30-31`: "payouts has no set_updated_at trigger"). No triggers on `tcs_remittance_log` affect locking. Notably, **live prod has zero farmers triggers** (live-probe2.json `farmers_triggers: {http:200, rows:[]}`), so the clone matches prod exactly on this axis (and is *closer to prod than the repo chain is* — see M-EXTRA-5).
- Constraints: the clone's `tcs_payout_partial_uq` (`r183_clone_tests.py:108-109`) faithfully mirrors prod's `uq_tcs_log_payout_id` (`20260911000000:231-233`, partial `WHERE payout_id IS NOT NULL`) which the function's `ON CONFLICT` requires. The one real omission: the clone payouts table has **no `payouts_status_allowed` CHECK** (prod: `20260911000000:58-59`, replaced by `20260912000000:108-114` with the 6-value vocabulary incl. `HELD_FOR_REVIEW`). This is outcome-neutral for S1–S3 — `PROCESSED` and `HELD_FOR_REVIEW` are both legal in prod — but it is a fidelity gap in the permissive direction (filed as M-EXTRA-1).
- RLS: prod has RLS on payouts/farmers, but `settle_payout_tcs` is SECURITY DEFINER owned by the migration role (postgres), and no `FORCE ROW LEVEL SECURITY` exists on farmers/payouts (grep: only `consent_log`, `20260825000007:65`) — so the function bypasses RLS in prod exactly as the clone's superuser calls do. No divergence.
- Columns: every column the function touches exists in the clone schema; the function installed and executed, proving sufficiency.

**(c) S1/S2 interleave fairness — FAIR, and outcome-proven.**
- S1 (`r183_clone_tests.py:222-265`): B's revocation is applied *before* A's thread starts (so the farmers row lock is held when A begins). A cannot block at the gate-3b read (plain SELECT under READ COMMITTED never blocks on an uncommitted row), nor at the payouts lock (B touched only farmers), nor at the tcs insert — so A's observed block is at the post-decision `cumulative_turnover` UPDATE; the harness's inference "KYC decision already made on stale value" is sound. B commits at t+1.2s (before A's commit), i.e., exactly "revocation commits between the read and the settle commit." `results.json` S1: `payout_status=PROCESSED`, `farmer_kyc=SUSPENDED`, `tcs_rows=1`, `settle_returns.tcs_deducted=1000` — the function verifiably passed gate 3b on the stale VERIFIED and took Branch A.
- S2 (`:267-290`) is a statement-level mirror (lock payout → read KYC → B commits → A marks PROCESSED): a *different* interleave variant with no blocking at all, showing the settle is not serialized even in the cleanest window. One wording nit on the chair's claim: "S1/S2 … using the VERBATIM #142 function body" — strictly, only **S1** runs the verbatim function; **S2 uses hand-written statements** mirroring the function's locking pattern. This does not weaken the result (S1 alone proves the race with the verbatim body; S2 isolates the locking semantics), but the sentence overstates S2's provenance.
- S3 (`:292-332`): the patched function differs from the verbatim one **only** by `FOR SHARE` on the gate-3b read (`extract_settle_fixed`, `:53-62`, with an assert that the original pattern is present — a surgical, verified patch). Result: `kyc_hold=true`, `HELD_FOR_REVIEW`, `tcs_rows=0` — and the semantics are right: after B commits, A's blocked `SELECT … FOR SHARE` re-evaluates the latest committed version (SUSPENDED) and takes the hold branch.

**(d) Is the race closed in production by anything outside these files? — NO.** READ COMMITTED (default, unchanged); no advisory locks anywhere in `supabase/`; `withCronLock` is cron-only single-flight and the revoker is a separate actor; `verify_farmer_payout_kyc` never touches payouts so no lock-order deadlock/serialization can arise; the TCS feature flag (`feature-flags.ts:39`, `ENABLE_TCS === 'true'`) gates whether the cron runs at all — a deploy-time mitigation, not a race closure. Note also that `release_escrow_for_order` has **three** callers (cron/release-escrow, farmer/payout-setup, orders/webhook — grep on pr142), so the release-boundary variant has multiple concurrent entry points.

**Verdict: HELD.** I could not break the test's fidelity on any axis that changes the S1/S2/S3 outcomes; the two caveats I found are filed as M-EXTRA-1 and M-EXTRA-2 and are outcome-neutral or out-of-scope of what S1–S3 claim.

### C4 — `process_checkout` trust gap on origin/main

**(a) DB-layer controls on fabricated values — NONE FOUND.** Complete trigger enumeration on `orders` at main:
- `orders_set_week_start` (init_schema:209-212, BEFORE INSERT) — sets `week_start` date;
- `trg_orders_updated_at` (`20260818100005:24`) — timestamp;
- `trg_audit_order_status` (`20260818100005:59-63`, AFTER UPDATE OF status) — writes `order_status_history` on fulfillment-status change only;
- `trg_orders_completed_at` (`20260912000000:67-71`) — stamps `completed_at`.
No trigger on `order_items` (grep: zero). No trigger reads `products.price_paise`/`price_per_unit` or recomputes `total_amount`/`price_locked`. CHECK constraints: `orders.payment_status` vocabulary (init:178 → `20260827000001:66-69` → `20261103000000:55-59`) — `'PAID'` is legal in every version; `payment_method IN ('COD','RAZORPAY')` (init:176) — `'RAZORPAY'` legal; `order_items.price_locked INTEGER NOT NULL` (init:222) — **no positivity CHECK, 0 passes**; no CHECK on `orders.total_amount`. The products price CHECK (`price_per_unit > 0`, init:85) is on the products table, which the RPC never reads for price (the `FOR UPDATE` on products at `20261021200000:140-142` locks rows but the price is never fetched).

**(b) Exposure — RPC reachable by authenticated in production.** The final privilege word on main is `20261021200000:197-198`: `REVOKE … FROM PUBLIC, anon; GRANT … TO authenticated, service_role`. I checked every migration after it on main (20261023000000 … 20261103000001): zero reference `process_checkout` (no redefinition, no revocation). `supabase/config.toml` exposes `schemas = ["public", "graphql_public"]` (line ~13). The clone's `F14_anon` result (`"denied (permission denied for function process_checkout)"`) confirms the anon/authenticated boundary behaves as coded, i.e., authenticated retains EXECUTE.

**(c) Idempotency — does not gate the exploit.** `20261021200000:96-105`: the replay short-circuit runs only `IF p_idempotency_key IS NOT NULL`; the clone passed `p_idempotency_key := NULL` (no dedup at all). With a key, the *first* fabricated order becomes the replay target — the fabrication persists either way. The discount path (`:107-112`) even validates the coupon against the caller-supplied `p_total_amount` (same trust class).

**(d) Downstream money consumers — they trust the fabricated values.**
- Webhook ESCROW_HOLD: `apps/os-gateway/src/app/api/orders/webhook/route.ts` computes `holdAmount` from `item.quantity × item.price_locked` per farmer (~lines 102-137) — fabricated `price_locked=0` ⇒ hold of 0.
- `release_escrow_for_order` (both main's `20261021200000` part 3 and pr142's replacement `20261104000000:118-126`): per-farmer payout amount = `ROUND(SUM(oi.quantity * oi.price_locked))` ⇒ payouts.amount inherits the fabrication.
- COD rail: `admin/orders/[id]/mark-cod-collected/route.ts` writes `ESCROW_HOLD` with `amount: order.total_amount` — trusts `orders.total_amount` verbatim.
- Admin settlement: `admin/payouts/[id]/review/route.ts` approves `HELD_FOR_REVIEW → PENDING` on `payouts.amount` (lines 63-90) → the payout cron settles it to `PROCESSED` with net disbursement. 
- `customers.total_spent += p_total_amount` (`20261021200000:127-131`) — clone F14 shows `total_spent=1` with canonical price 50000 paise.
- Normal path does compute prices: `checkout-service.ts:84` (`PriceResolver.resolvePrices(items)`) → `order-persister.ts:60-103` passes resolved values into the RPC — so the gap is precisely "RPC trusts caller, app path is honest," as claimed.
- Clone F14 (`results.json`): under `SET ROLE authenticated`, total=1 paise, `price_locked=0`, status PAID → order persisted (`79a8b404…`), stock 10→8 genuinely decremented, `customer_total_spent=1`, verdict TRUST-GAP-CONFIRMED.

**Verdict: HELD.** I additionally found that the one amount-reconciliation control that exists (webhook underpayment guard) is itself bypassed by this exploit — see M-EXTRA-3 — which *strengthens* the severity claim rather than refuting it.

### C5 — `orders.farmer_id` is dead weight; farmer-read policy vacuous for real orders

**Writers — NONE, exhaustively.** Across `origin/main`, `pr142`, `pr143`, `pr146`, `fix/r181`, `docs/r181`:
- No `INSERT INTO … orders` includes `farmer_id` anywhere in `supabase/`, `apps/`, `scripts/` (the only hit of any kind is the *eval test* `.agents/evals/behavioral/tests/test_family_member_rls.py:166`, which pre-fills it).
- No `UPDATE orders … farmer_id` anywhere.
- Both real checkout writers omit it: `process_checkout` INSERT list `20261021200000:114-118` (customer_id, customer_name, customer_phone, customer_address, total_amount, farmer_tip, razorpay_order_id, request_ip, cluster_id, payment_method, payment_status, idempotency_key, coupon_code) and `process_guest_checkout` INSERT list `:274-278` (same shape).
- App-side post-RPC: `order-persister.ts` only calls the two RPCs (`:55-103`); its only `farmer_id` reference is a **read** of `products.farmer_id` for FCM fan-out (`:150-160`). Webhook updates only `payment_status`/`razorpay_payment_id` (`webhook/route.ts:328-335`); admin status route updates only `status` (`admin/orders/[id]/status/route.ts:94-98`).
- The only consumers of `orders.farmer_id` in migrations are READS that therefore always see zero rows: trust-signals `COUNT(*) … WHERE farmer_id = p_farmer_id` (`20260814000003:42`, `20261024000000:18`) — an additional latent defect consistent with the chair's framing.

**Policy — no other disjunct.** pr143's "Farmer reads orders" (`20260814000005:66-78`) is `farmer_id IN (SELECT id FROM farmers WHERE user_id = auth.uid()) OR farmer_id IN (SELECT fm.farmer_id FROM family_members fm WHERE fm.is_active AND (fm.user_id = auth.uid() OR fm.phone_number = auth.jwt()->>'phone'))`. **Both** disjuncts key on `orders.farmer_id`; there is no order_items join, no customer linkage. `20260818100003` does not touch orders policies; the only other orders SELECT policy on pr143 is the customer-side one (`20261010000002:24-29`, keyed on `customer_id`). With `farmer_id NULL` on all real orders, `NULL IN (…)` is not true ⇒ the farmer policy (and its family ReBAC arm) can never match a real order. F-15's "vacuous for real orders" stands.

**Designed multi-farmer orders.** `20260912000000:268-274`: per-farmer amounts via `order_items ⋈ products GROUP BY p.farmer_id`; the same file's composite unique comment states "one order can span multiple farmers (order_items -> products.farmer_id)"; the notification path likewise fans out per-product farmers (`order-persister.ts:144-160`). A single `orders.farmer_id` cannot represent this — as claimed.

**Test bypass confirmed:** `test_family_member_rls.py:163-170` `_mk_order` inserts `orders (id, farmer_id, customer_name, customer_phone, …)` directly — never through checkout.

**One nuance that does NOT refute the claim:** the app's farmer-facing orders endpoint (`app/api/farmer/orders/route.ts`) uses `getSupabaseServerAdmin()` (service role, line 26) and derives orders via `products → order_items → orders` (lines 39-71), so farmer order visibility in the *app* does not depend on the vacuous policy. The chair's claim is about the policy and the unwritten column — both true — but any impact statement should note the app route compensates operationally (the policy is dead code for real orders, not a farmer-visible outage).

**Verdict: HELD.**

### C6 — farmers census

**Artifact↔claim match (exact):** `f02_census.json` → `{total:36, with_pan:0, with_upi:0, with_bank:0, with_ifsc:0, with_phone:36}`; `f02_census2.json` → `{with_lat:35, with_lng:35, with_name:36}`. The chair's aggregate ("36 rows, 36 with phone, 36 with name, 35 with lat/lng, 0 with bank/IFSC/PAN/UPI") reproduces these fields verbatim.

**Internal consistency:** all counts ≤ total=36 ✓; `with_lat == with_lng` (paired columns) ✓; two independent probe calls both `http:200` with well-formed single-row aggregates ✓; no contradictory count appears anywhere else in the r182/r183 evidence set (grep for other farmer counts found none).

**Column-name validity vs recorded live schema:** the full live farmers column census is recorded in `r182-work/evidence/live-probe.json` → `farmers_columns` (http 200, 36 columns) and includes `name` (text, NOT NULL), `phone` (text, NOT NULL), `lat`/`lng` (numeric, nullable), `pan_number`, `bank_account_number`, `bank_ifsc_code`, `payout_upi_id` (all nullable text). Every column the census must have counted exists under those names. Cross-check with live-probe2.json `farmers_col_grants` (the only farmers column data in probe2): `bank_account_number`, `bank_ifsc_code`, `pan_number`, `phone`, `payout_kyc_status`, `user_id` — consistent subset. live-probe3.json contains no farmers column data (its `polcols` probe 400'd). The probe channel demonstrably records failures (live-probe2 `farmers_polcolumns` http 400 with the full PG error; live-probe3 `polcols` same), so a `http:200` census implies the SQL parsed and the columns resolved on the live schema — the census cannot have silently counted a wrong/renamed column.

**Limitations (why this is HELD and not "verified beyond doubt"):**
1. The artifacts record no SQL text and no timestamp — the "2026-11-06" date and the exact column set (e.g., that `with_upi` counted `payout_upi_id` and not `payout_upi_pending`) are not re-derivable from the artifacts alone.
2. `phone` and `name` are NOT NULL in the live schema, so "36 with phone / 36 with name" is structurally guaranteed (COUNT of a NOT NULL column = COUNT(*); empty strings would still count). The informative numbers are the nullable-column ones (35 lat/lng; 0 bank/IFSC/PAN/UPI).
3. The chair's evidence pointer is off by one file: the farmers column census is in **live-probe.json**, not live-probe2/3 (M-EXTRA-4).
4. Single-source: I cannot re-run the probe, and no second artifact independently corroborates `total=36`.

**Verdict: HELD** — internally consistent, column-consistent with the recorded live schema, and faithful-error-recording probe channel; external validity (freshness, exact SQL) rests on the chair's process, not on the artifacts.

---

## Additional findings (M-EXTRA)

- **M-EXTRA-1 (clone methodology, minor):** `SCHEMA_SETTLE` (`r183_clone_tests.py:74-110`) omits the production `payouts_status_allowed` CHECK (`20260911000000:58-59`, superseded by `20260912000000:108-114` with `('PENDING','PROCESSING','PROCESSED','FAILED','HELD_FOR_COMPLIANCE','HELD_FOR_REVIEW')`). Outcome-neutral for S1–S3 (both statuses written are legal in prod), but the clone is structurally more permissive than prod: a future "fix" variant that wrote a status outside the prod vocabulary would pass the clone and fail in prod. Recommend adding the 6-value CHECK to the clone schema in future rounds.
- **M-EXTRA-2 (pr142 defect, extends C2):** the release-time KYC read (`20261104000000:145-148`) is unlocked, and the S3 FOR SHARE fix covers only the settle gate. Consequence chain: a revocation committing after the release-time read lands the payout as `PENDING` instead of `HELD_FOR_REVIEW`; the claim boundary (`20261104000002:85-94`) then freezes it (not claimable), so money does not move — but the row is **stranded**: `quarantine_unverified_pending_payouts()` is invoked only at migration time (`20261104000002:65-69`) and by tests (`wo-e-money-truth.test.ts:164`); no recurring sweeper calls it (grep over pr142 apps/), so post-migration wrongly-PENDING rows are invisible to both the cron and the admin review queue. Also note `release_escrow_for_order` has three callers on pr142 (cron/release-escrow, farmer/payout-setup, orders/webhook), widening the release-boundary race's entry points.
- **M-EXTRA-3 (main defect, strengthens C4):** the webhook's amount reconciliation only guards the `PENDING→PAID` transition (`webhook/route.ts:305-313` underpayment refusal). An order already `PAID` via the direct RPC hits the early path at `:291-295` ("already processed. Skipping.") which **skips the amount check** and calls `ensureEscrowHold(…, true)` — writing the ESCROW_HOLD from fabricated `price_locked × quantity`. The single amount control in the payment path is therefore bypassed by the same exploit C4 describes.
- **M-EXTRA-4 (claim hygiene, C6):** the chair's C6 instruction cites live-probe2.json/live-probe3.json for the farmers column census; the full 36-column census actually lives in **live-probe.json** (`farmers_columns`). live-probe2's `farmers_col_grants` lists only the 6 columns carrying column-level ACLs; live-probe3 has none. The substantive check still passes (see C6), but future rounds should cite the right artifact.
- **M-EXTRA-5 (prod-vs-repo drift, clone-relevant):** live prod has **zero** triggers on farmers (live-probe2 `farmers_triggers: []`), while the repo chain creates `trg_farmers_updated_at` (`20260818100005:18`). Two consequences: (i) the clone's trigger-free farmers table matches prod *better* than it matches the repo chain — no fidelity loss for the race tests; (ii) it is one more data point that prod's shape is off-book relative to the chain (consistent with the r241/r242 repair comments).
- **M-EXTRA-6 (prod policy exposure, C1/C6-adjacent):** live-probe2 `farmers_policy_exprs` shows prod farmers carries `"Enable read for all"` — `SELECT true TO public` — plus id-space-mixed `"Farmer reads own record"` / `"Farmer updates own record"` (`auth.uid() = id`). Nothing in the #143 chain drops "Enable read for all" (the hardening file drops only "Enable insert for all"/"Enable update for self"/`farmers_update_self` at `:93-97`; chain-wide grep for that policy name: zero hits), and the chain *recreates* the two id-space policies (`20260807100000:18-26`). Combined with the census (36 phones/names, 35 lat/lng) and the recorded anon column-level SELECT grants on `phone`, `user_id`, `bank_account_number`, `bank_ifsc_code`, `pan_number`, `payout_kyc_status` (live-probe2 `farmers_col_grants`), farmers PII — and the bank/PAN columns once populated — remain world-readable **after** #143 applies. The chair's C1 verdict (policy survives) is correct; this is the flip side that the surviving-policy inventory is strictly larger and includes a world-read grant #143 does not retire.

## Dissent / uncertainty

1. **C3 wording nit:** the chair's "S1/S2 reproduced the race … using the VERBATIM #142 function body" is accurate for S1 only; S2 is a hand-statement mirror of the locking pattern. The verdict is unaffected (S1 alone carries the verbatim-body proof; `results.json` S1 shows Branch A executed with `tcs_rows=1`).
2. **C6 external validity:** I verified internal consistency and schema-column consistency, not freshness or probe-SQL fidelity — the artifacts contain neither SQL nor timestamps. If the chair's process log (not in scope here) is wrong about when/what was probed, my HELD verdict inherits that risk. The `http:200` + faithful-400-recording pattern is the strongest available counter-indicator of error.
3. **C5 impact framing:** "vacuous for real orders" is true of the RLS policy, but the farmer-orders app route compensates via service-role + order_items join, so there is no farmer-facing outage today. If the chair's downstream impact statements go beyond "dead policy + unwritten column + broken trust-signal counts," they should be re-checked against that route.
4. **C2 severity at the release boundary:** the release-time unlocked read does not move money by itself (the claim boundary freezes the resulting PENDING row); the material money-moving race is the settle-boundary one (S1). I would keep the two ranked separately in the register.
5. I did not attempt to re-run the clone tests (no instruction to; the pgserver data dir is present but re-running would not add evidence beyond the recorded results and my static verification of every input).

---

## Chair adjudication appendix (r1, 2026-11-06 — appended at commit time)

1. **Model-identity correction:** this report's header self-describes as "Claude Opus" because the launch prompt requested that model. The runtime's execution record reports **`glm-5.3`** for this run. The chair requested a cross-family challenger; the runtime did not confirm one. Per the anti-theatre rules, the run is labeled **same-model (glm-5.3), cross-session, cross-prompt** — no cross-model independence is claimed for it.
2. **Verdicts adopted:** C1–C6 HELD; M-EXTRA-1/2/3/4/5/6 adopted into the correction log (§1 C-B/C-D, §4 fidelity notes, register updates). M-EXTRA-3 (webhook amount-reconciliation bypassed for already-PAID orders) was independently re-verified by the chair from `webhook/route.ts:291-295` and folded into F-14 as a severity amplifier.
3. **Wording corrections adopted:** "S1/S2 … verbatim function body" is accurate for S1 only (S2 is the hand-statement mirror); the farmers column census lives in `live-probe.json` (not probe2/3).
4. **Runtime metadata:** agent ID `agent-2e9e0813-fb53-40af-ae79-a98463cff79c`, tokens prompt 128,929 / completion 442 (runtime-reported, not independently auditable).
