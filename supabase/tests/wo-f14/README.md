# WO-F14 — checkout money-trust regression suite

Database-level regression tests for **WO-F14** (issue #147): the
`public.process_checkout` money-trust defect (F-14), fixed by migration
`supabase/migrations/20261106000000_wo_f14_checkout_money_trust.sql`.

## Monetary unit

All money columns are **INTEGER PAISE**: `orders.total_amount`,
`orders.farmer_tip`, `order_items.price_locked`, `products.price_per_unit`,
`coupons.discount_value` (fixed) / `min_order_value` (post-20261001000000
paise unification). **1 unit = 1 paise = Rs 0.01. Rs 1.00 = 100 paise.**
The one-paise test (T01) sends `p_total_amount := 1` — one paise, *not*
Rs 1.

## What the suite proves

| Test | WO §4 item | Threat | Baseline (902d900, no fix) | With fix |
|---|---|---|---|---|
| T01 | 1 | one-paise total (Rs 0.01) for Rs 100.00 of goods | **FAIL** — order persisted | PASS — `PRICE_MISMATCH` |
| T02a | 2 | tampered item price (1 paise/unit vs 5000 catalogue) | **FAIL** — `price_locked=1` persisted | PASS — `PRICE_MISMATCH` |
| T02b | 2 | zero item price | **FAIL** — `price_locked=0`, total 0 persisted | PASS — `PRICE_MISMATCH` |
| T03 | 3 | caller sets `payment_status := 'PAID'` at creation | **FAIL** — order born `PAID` | PASS — `PAYMENT_STATUS_NOT_CALLER_AUTHORIZED` |
| T04a | 4 | negative farmer tip (−5000 paise) | **FAIL** — persisted, total underpays | PASS — `INVALID_TIP` |
| T04b | 4 | duplicate `razorpay_order_id` binding | PASS — blocked by the pre-existing partial unique index `uq_orders_razorpay_order_id` (migration 20261009000000) | PASS (regression guard) |
| T04c | 4 | COD order binding a gateway order id (rail crossing) | **FAIL** — accepted | PASS — `COD_ORDER_CANNOT_BIND_GATEWAY_ID` |
| T05 | 5 | legitimate COD checkout (server total, tip, stock, states) | PASS | PASS |
| T05b/c/d | 5 | coupon parity: percentage/min-not-met/fixed, mirroring `checkout-service.ts` | PASS | PASS |
| T06 | 6 | duplicate idempotency key | PASS | PASS |
| T07 | 7 | two sessions race for the final inventory unit | PASS — exactly one winner, one `OUT_OF_STOCK`, no oversell | PASS |
| T08a | 8 | `anon` executes the RPC | PASS — denied (no EXECUTE) | PASS |
| T08b | 8 | authenticated role without JWT context | PASS — `UNAUTHENTICATED` guard | PASS |
| T09a | 9 | `authenticated` executes `process_guest_checkout` | PASS — denied | PASS |
| T09b | 9 | `service_role` guest COD checkout | PASS | PASS |
| T10a/e | — | tip bounds: 5001 paise rejected; 5000 accepted | **FAIL** — 5001-paise tip persisted | PASS — `INVALID_TIP` / accepted |
| T10b/c | — | quantity maximum 1000 and cart maximum 50 lines | **FAIL** — both persisted | PASS — `INVALID_QUANTITY` / `TOO_MANY_ITEMS` |
| T10d | — | quarter-kilogram quantity remains accepted | PASS | PASS |
| T11a/b | — | 0.25 bunch rejected; one whole bunch accepted | **FAIL** — fractional bunch persisted | PASS — `INVALID_QUANTITY_FOR_UNIT` |
| T11c–T11f | — | litre/dozen/piece/100g: whole accepted, fractional rejected (every ListingPortal unit) | **FAIL** — fractional non-kg quantities persisted | PASS — `INVALID_QUANTITY` |
| T12a | — | finite-use coupon cannot be redeemed without a reservation | **FAIL** — redeemed with no reservation | PASS — `COUPON_RESERVATION_REQUIRED` |
| T12b | — | valid server-created reservation is linked to the order transactionally | **FAIL** — baseline RPC has no reservation parameter `[42883]` | PASS — linked atomically |
| T12c | — | committed use prevents another reservation beyond `max_uses` | **FAIL** — over-capacity reservation persisted | PASS — `COUPON_USAGE_LIMIT_REACHED` |
| T12d/e | — | expired reservation cannot be redeemed and frees capacity | **FAIL** (d) / PASS (e) | PASS |
| T13 | — | two sessions race for final coupon reservation; only one wins | **FAIL** — capacity exceeded | PASS — serialized, no over-reservation |
| T14a | — | cancel COD_PENDING order: release reservation without decrementing unrelated committed uses | **FAIL** — no coupon-aware cancel on baseline | PASS |
| T14b | — | collect COD at a delivery stage, then ordinary cancel refused with payment/escrow/coupon state intact | **FAIL** — no atomic collection RPC on baseline | PASS — refused, every artefact intact |
| T15a/b | — | guest service-role path requires a finite-use reservation and links it transactionally | **FAIL** — guest limited-coupon bypass / no reservation parameter `[42883]` | PASS |
| T16 | — | COD collection undo reopens the coupon reservation and reverses escrow; recollection commits once | **FAIL** — no coupon-aware COD undo on baseline | PASS — reopened and recommitted exactly once |
| T17a | — | raw-lock mechanism: coupon→products inversion deadlocks, shared products→coupon order does not | PASS (mechanism proof, tree-independent) | PASS |
| T17b | — | real `cancel_order_and_restore_stock` under the checkout lock sequence (product row held first) | PASS — baseline cancel takes no coupon locks (the inversion was introduced and fixed inside this branch; deterministic pre-fix reproduction in the PR evidence) | PASS — no deadlock, cancel completes |
| T19a | — | atomic collection: COD_PAID + reservation `used` + `current_uses`=1 + ESCROW_HOLD PENDING in one transaction | **FAIL** — no atomic collection RPC on baseline | PASS |
| T19b | — | idempotent re-collection: `already_collected`, no double count, single hold | **FAIL** | PASS |
| T19c | — | inconsistent reservation aborts the WHOLE collection (order stays COD_PENDING, no hold) | **FAIL** | PASS |
| T20a | — | guest tampered total rejected against catalogue-authoritative recomputation | **FAIL** — arbitrary guest totals persisted | PASS — `PRICE_MISMATCH` |
| T20b/c | — | guest caller-asserted `PAID` / COD+gateway-id binding rejected | **FAIL** — both persisted | PASS — derived initial state / rail purity |
| T20d | — | non-production mock cart keeps the documented legacy gateway-trusted path | PASS | PASS |
| T20e | — | guest catalogue cart with CORRECT total + TAMPERED line price/name: canonical values persisted | **FAIL** — tampered line values persisted verbatim | PASS — `products.price_per_unit`/`name` persisted |
| T21a | — | atomic Razorpay capture: PAID + payment id + coupon commit in one transaction (no escrow row from the RPC) | **FAIL** — no capture RPC on baseline | PASS |
| T21b | — | capture replay idempotent: `already_paid` + `already_committed`, no double count | **FAIL** | PASS |
| T21c | — | already-PAID order with stranded `reserved` reservation reconciled: coupon committed exactly once | **FAIL** — the fail-open split's stranded state was unrepairable | PASS — repaired through the same RPC |
| T21d | — | underpayment refused with NO state change | **FAIL** | PASS |
| T21e | — | invalid reservation state aborts the WHOLE capture (order stays PENDING) | **FAIL** | PASS |
| T21f1/f2 | — | COD order (`not_a_razorpay_order`) and CANCELLED razorpay order (`order_cancelled`) refused without writes | **FAIL** | PASS |
| T14c | — | unflagged cancel of a COD_PAID order refused; refund-flagged cancel: REFUND_INITIATED + hold REVERSED + coupon use reversed + stock restored, atomically | **FAIL** — baseline cancel ignored the collected-cash state | PASS |
| T19d | — | pre-delivery collection refused with no state change | **FAIL** — baseline collected at any stage | PASS — `order_not_in_collection_stage` |
| T22a | — | raw-lock mechanism: products→customer vs customer→products inversion deadlocks; shared customer-first order does not | PASS (mechanism proof, tree-independent) | PASS |
| T22b | — | real `process_guest_checkout` under the authenticated first-checkout customer-first lock sequence | PASS on pre-round-4 branch head only in the sense that the defect was introduced inside this branch — deterministic pre-fix reproduction in `evidence/tests_lockorder_red.txt` (deadlock 40P01, authenticated-side victim) | PASS — no deadlock, guest order persisted, stock decremented exactly once |
| T23a | — | real `process_checkout` for an ALREADY-LINKED customer (the branch T22 did not cover) under the guest customer-first lock sequence | PASS on pre-round-5 branch head only in the sense that the defect was introduced inside this branch — deterministic pre-fix reproduction in `evidence/tests_lockorder2_red.txt` (deadlock 40P01 inside the real RPC at the orders INSERT; authenticated-side victim, order not persisted) | PASS — no deadlock, order persisted, stock decremented exactly once |
| T23b | — | mechanism: text-keyed product ordering deadlocks under mixed-case payload hex; the shared uuid-keyed order does not | PASS (mechanism proof, tree-independent) | PASS |
| T24a | — | review round 6 (NF-5): an HONEST mixed cart (catalogue + non-production mock line) persists — catalogue line CANONICAL, mock line caller price | FAIL on the pre-round-6 head in the sense that the per-line assertion did not exist; the mixed-cart hole itself is `evidence/`-reproduced via T24b | PASS — canonical 3333 persisted, mock 777, total 7443 |
| T24b | — | review round 6 (NF-5): a mixed cart with a TAMPERED catalogue line price (total consistent with the tampered price — exactly the shape the old cart-wide mock bypass accepted) | FAIL on the pre-round-6 head — `evidence/tests_mixedcart_red.txt` (the tampered mixed cart PERSISTED) | PASS — PRICE_MISMATCH, no order row |
| T24c | — | review round 6 (NF-5): a PURE-mock cart (dev-only lane) keeps the legacy gateway-trusted total — no global rejection of legitimate mock carts | PASS (T20d parity) | PASS — total 1234 persisted |

T22 was added by the review round 4 (GPT cross-review P1/P2): the guest
customer upsert now runs BEFORE the product locks (one shared
customer → products → coupons → reservations discipline), and all three
function replacements drop deployed overloads through `pg_proc`
(42725-safe, `.agents/AGENTS.md` §2) instead of hardcoded signatures.

T23 was added by the review round 5 (the r254 four-lens battery): the
authenticated branch for an ALREADY-LINKED customer read its customer row
with a plain SELECT and only touched customers again at the counters
UPDATE — after the product loop — so it still inverted against the guest
customer-first upsert (NF-1). The fix takes the customer row `FOR UPDATE`
before the product loop. All four product-lock/persist loops now sort by
`(je.value->>'product_id')::UUID` — raw text ordering is client-controlled
and mixed-case hex inverts lock order across sessions (NF-2). The
authenticated coupon-capacity pre-check now counts linked reservations
exactly like the capacity trigger and the guest path (NF-3). And the two
pre-existing inventory-restore paths (`fail_order_and_release_inventory`,
`expire_unpaid_orders`) are overlaid forward-only with sorted per-row
restores via pg_proc-driven drops (NF-6), completing the family-wide F-1
sorted-products discipline.

T10–T21 were added progressively (T10–T16 after the original 17-verdict
evidence; T17/T19/T20 by the pre-PR adversarial review; T14c/T19d/T20e/T21
and the deterministic T13 barrier by the chair-directed round-3 review). The
evidence in `evidence/` has been **regenerated from scratch for the corrected
branch head**: 58 verdicts per run, baseline **18 PASS / 40 FAIL** (six F-14
money-trust vectors plus the checkout-boundary, coupon-lifecycle,
collection-atomicity, guest-trust, Razorpay-capture-atomicity, COD-refund and
canonical-line-persistence gaps live), fix **58 PASS / 0 FAIL** — from the
root migration tree and from the `apps/os-gateway` tree copy, each run twice
on the same disposable database. Review round 4 re-ran the extended suite
(60 verdicts) on the round-3 branch head (**red**: 59 PASS / 1 FAIL — T22b
deadlocks, the authenticated-side session is the victim) and on the round-4
fix (**green**: 60 PASS / 0 FAIL, run twice) — `tests_lockorder_*.txt`.
Review round 5 re-ran the extended suite (62 verdicts) on the round-4 head
`16b9f87` (**red**: 61 PASS / 1 FAIL — T23a deadlocks, the authenticated
session is again the victim, this time on the existing-customer branch) and
on the round-5 fix (**green**: 62 PASS / 0 FAIL, run twice) —
`tests_lockorder2_*.txt` (full run logs archived as
`run_all_r255_{red,green,green_rerun}.log`).

Review round 6 (GPT independent cross-review of `a13f173`): the guest
mixed-cart trust boundary is now PER-LINE (NF-5 closed) — any cart containing
a catalogue line validates that line against canonical server prices, and
only a pure-mock cart (zero catalogue lines — impossible in production, where
PriceResolver rejects mock items) keeps the legacy gateway-trusted total;
T24a/b/c pin the three behaviours. The suite's synchronization barriers
(T13/T17/T22/T23 — 27 wait loops) are now **fail-closed**: a wait state that
is never observed within its poll window raises instead of silently
proceeding (GPT finding 3 — a green run now PROVES the interleave happened).
The suite total is **65 verdicts** (`run_all.sh` `EXPECTED_COUNT`).
The whole rig is reproducible off-repo via `harness/ci_run.sh` (throwaway
vanilla PostgreSQL 17 cluster + Supabase shim + pg_net/pg_cron stubs + full
chain replay) and runs as the required CI gate **J5 · wo-f14 deterministic
suite** in `.github/workflows/w1-gate.yml` (GPT finding 4).

Coupon capacity semantics in the current candidate: an unlinked pre-checkout
reservation expires after its 30-minute TTL; once attached to an order, it
continues to hold capacity even after that timestamp until the order is paid,
cancelled or failed. Both authenticated and service-role guest checkout RPCs
attach the reservation inside the order transaction. Razorpay capture and COD
cash collection both commit a reservation to `used`; cancellation releases a
still-reserved claim or reverses one previously committed use. T14 exercises
the cancellation legs; T15 exercises the guest checkout linkage; T16 verifies
that the existing COD undo route reopens rather than consumes coupon capacity.

The authenticated execution context is real: every authenticated attack test runs
`SET ROLE authenticated` with `request.jwt.claims` / `request.jwt.claim.sub`
set exactly the way PostgREST sets them after JWT verification, and calls
the RPC directly — the F-14 attack path. T15 also calls the legacy guest RPC
as `service_role`, matching its intended gateway-only permission boundary.

## Running

**Supabase staging** (roles `anon`/`authenticated`/`service_role` and the
`auth` schema exist natively; the migration chain must be applied):

```bash
PGHOST=<session-pooler> PGPORT=5432 PGUSER=postgres PGDATABASE=<staging-db> \
    bash run_all.sh
```

**Local vanilla PostgreSQL 15+** (offline, disposable): see
`local_harness/build_test_db.sh` — it applies `local_harness/supabase_shim.sql`
(platform roles, `auth.uid()`/`auth.jwt()` from the `request.jwt.*` GUCs,
`storage.objects`/`foldername`, Supabase default privileges) and SQL-only
`pg_cron`/`pg_net` stubs, then replays the chain. This is how the evidence
in `evidence/` was produced (PostgreSQL 17.11, portable Debian debs). The
script needs `psql` on `PATH` plus `PGBASE` (server tree) and `PGDATA`
(cluster dir); `run_all.sh` likewise uses the ambient `psql` and `PG*`
environment.

**Never run against production** — the suite writes orders, customers,
coupons and stock movements.

## Rerun safety

The suite is **rerun-safe**: `fixtures.sql` mints a per-run nonce
(`wof14_run.nonce`) so every order-creating test builds its idempotency key
as `<test>-<nonce>` (T04c mints its never-bound gateway id the same way),
and it resets the three fixture products' stock. A second invocation
against the same — now dirty — test database produces identical verdicts
because no run can land on the idempotency-replay path of an earlier run;
T06 still exercises replay deliberately within a run, calling twice with
its own per-run key. The `*_rerun.txt` files in `evidence/` are exactly
such second invocations.

## Evidence status

The committed `evidence/` logs are **current for this branch head** and cover
the complete T01–T24 suite (65 verdicts per run since review round 6; the
runner hard-fails on any
missing or failing verdict). They were produced on **PostgreSQL 17.11**
(portable Debian 17.11-0+deb13u1 debs) with the `local_harness/supabase_shim.sql`
platform shim — **not** a live Supabase/PostgREST integration run. The
authenticated execution context is real (`SET ROLE authenticated` +
`request.jwt.*` GUCs), but the platform itself is simulated by the shim.

Six runs on three disposable databases, all via the committed scripts
(`local_harness/build_test_db.sh`, `run_all.sh`) with per-run idempotency-key
nonces and fixture stock reset:

| Database | Migration chain | Run 1 | Run 2 (same DB) |
|---|---|---|---|
| `wof14_base` | 87 pristine baseline migrations (origin/main `a4a0d08`, migration-equivalent to base `902d900`) | **18 PASS / 40 FAIL** | **18 PASS / 40 FAIL** |
| `wof14_fix` | 88 migrations — root `supabase/migrations/` tree | **58 PASS / 0 FAIL** | **58 PASS / 0 FAIL** |
| `wof14_fixapp` | 88 migrations — `apps/os-gateway/supabase/migrations/` tree | **58 PASS / 0 FAIL** | **58 PASS / 0 FAIL** |
| `wof14_red` | 88 migrations — branch head `0ef339b` code, suite extended with T22 | **59 PASS / 1 FAIL** (T22b) | — |
| `wof14_green` | 88 migrations — review round 4 fix (customer-first guest upsert, pg_proc drops) | **60 PASS / 0 FAIL** | **60 PASS / 0 FAIL** |
| `wof14_red` (round 5) | 88 migrations — round-4 head `16b9f87` pristine, suite extended with T23 | **61 PASS / 1 FAIL** (T23a) | — |
| `wof14_green` (round 5) | 88 migrations — round-5 fix (existing-customer lock, uuid sort keys, capacity predicate, sorted restores) | **62 PASS / 0 FAIL** | **62 PASS / 0 FAIL** |
| `wof14_red6` (round 6) | 88 migrations — round-5 head `a13f173` pristine, suite extended with T24 | **64 PASS / 1 FAIL** (T24b — the mixed-cart hole) | — |
| `wof14_green6` (round 6) | 88 migrations — round-6 fix (per-line mixed-cart boundary) | **65 PASS / 0 FAIL** | **65 PASS / 0 FAIL** |
| ci_run throwaway ×2 (round 6) | 88 migrations — `harness/ci_run.sh` from-scratch cluster (shim + stubs + chain), the exact J5 CI path | **65 PASS / 0 FAIL** | **65 PASS / 0 FAIL** |

On the baseline the 40 FAILs are the point: the six F-14 money-trust vectors
(T01, T02a/b, T03, T04a, T04c) plus the checkout-boundary gaps (T10a/b/c,
T11a/c/d/e/f, T12a/b/c/d, T13, T14a/b/c, T15a/b, T16), the missing atomic
collection and stage guard (T19a/b/c/d), the guest money-trust gaps
(T20a/b/c/e) and the missing Razorpay capture RPC (T21a–f2) are all live
there. The runner's hard-fail exit on the baseline is expected and correct.

Both migration trees are byte-identical (verified by `diff -rq` before the
runs; `build_fix.txt` and `build_fixapp.txt` each replay the full 88-file
chain to zero failures). The two trees are tracked separately upstream and
must be kept in sync manually.

SHA-256 of the evidence files:

```
c8668dfb85864bb810d8aaf4ec441a70b1ed9e1202ab830cefec8d464f6a3cc3  build_baseline.txt
bb235ad7f5f5d1f8a2f1dccf37490a75bbd68336256ebe07e055b04dbf4399f3  build_fix.txt
8301f4645f37bc33f6872f8348c9a03997a61690605b30cad473150c50775b4f  build_fixapp.txt
83945b44c5a541004f0f3691d8ea0dd888a873e7202bd0627b2853436d0bf64d  tests_baseline.txt
69a11cc5e1682ef966215f1a0f988ce412146e39da0924580b00aa9cf186ce25  tests_fix.txt
b92841d36a8c333e541f15e84e5fd5c6223fca51d694a55378b768fe7c41b3a5  tests_fixapp.txt
6dfe5fb82031c7b28f2e2e6fa96e3b1ec6b2b7ddfb43d06e52920c38e0d89a8a  summary_baseline.txt
1e1c11d665a374a62eeb0ce859c48d2460019c898097e8b2c85d9ba632f05fa8  summary_baseline_rerun.txt
da853667a2eb5e9c8cf23e1c766babe3a0c8afdf3be6db2b7c9d660c19fd59ca  summary_fix.txt
e4b0e7a9d79d434adddad8cd67cc477c736363fadb48cb63440a51c3ae04f11a  summary_fix_rerun.txt
0ec456ee6b93bf7da4a59e753a4082058e7e9dd71dd4c777c65927d690c82821  summary_fixapp.txt
16dab625fd4918fdc81be622862151e3bdac5af33bb4017622868135a29e17e1  summary_fixapp_rerun.txt
547b0c7e8f632ccc2d64252e08f58b1793c4fef6b3130f7426a171ed26714bef  tests_lockorder_red.txt
364b42e74a463233fc06d734f84e32ab051cb17152503cc52213afbd398cc9cd  tests_lockorder_green.txt
3cd1f02839ed50fb342501e7958d30b6b279e0e95fddfdeccf68e21ed963f14b  tests_lockorder_green_rerun.txt
6fc5ba2b6fa005cd6606aa7325c624445f7bd39d24f4b5cab1f7ecd5e95e95e5  summary_lockorder.txt
71f7a5106ef41b89d45c5fa3a3d7bb34e87164c31fc08bee6d2775cbcd973772  tests_lockorder2_red.txt
fb88900c8c6d04dc2ba9a82e063f7612ca7377e55e1a46d437e6269f3ada8ca7  tests_lockorder2_green.txt
ea532d29662c149fd7abb0f516f845436c0167b537104b42faea54fef42f47d7  tests_lockorder2_green_rerun.txt
cb2270b8bf3411ca153c4e6cf2dd801f75a5ff24100381a2835f6e1943e21c6a  summary_lockorder2.txt
add8c5df3c0a1959c8087b808beb419ddefd3c9e3b1b5ec7c5977f56ad413345  run_all_r255_red.log
501d5613a83e224cc3a92c53905dfaf41687d61b9688717b11335069a86f086a  run_all_r255_green.log
af65c62a0b29c37290c71987ec69e65154cfde987e3b08a9413141d06c9cd651  run_all_r255_green_rerun.log
7aa3c91cd423da5211d0e7a9753c1c1db12977737b7d6771bfc858a385284b54  run_all_r256_red.log
f3680ac06beeff54daa939f7b48a74cc7dc8384dd4f99685f4eb1ff344b27e2e  run_all_r256_green.log
70db5aa01071edac416d1658056770be080836966ad0530c48c80b12072128d6  run_all_r256_green_rerun.log
4797b04f3feb68c94fd4696c3630a4c0636cb3144284e12af6c3c6b93385a9ce  tests_mixedcart_red.txt
```
