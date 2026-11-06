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
| T14b | — | collect COD then cancel: reverse exactly one committed coupon use | **FAIL** | PASS — exactly one use reversed |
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

T10–T20 were added progressively (T10–T16 after the original 17-verdict
evidence; T17/T19/T20 by the pre-PR adversarial review). The evidence in
`evidence/` has been **regenerated from scratch for the corrected branch
head**: 48 verdicts per run, baseline **18 PASS / 30 FAIL** (six F-14
money-trust vectors plus the checkout-boundary, coupon-lifecycle,
collection-atomicity and guest-trust gaps live), fix **48 PASS / 0 FAIL** —
from the root migration tree and from the `apps/os-gateway` tree copy, each
run twice on the same disposable database.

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
the complete T01–T20 suite (48 verdicts per run; the runner hard-fails on any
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
| `wof14_base` | 87 pristine baseline migrations (base `902d900`, no fix) | **18 PASS / 30 FAIL** | **18 PASS / 30 FAIL** |
| `wof14_fix` | 88 migrations — root `supabase/migrations/` tree | **48 PASS / 0 FAIL** | **48 PASS / 0 FAIL** |
| `wof14_fixapp` | 88 migrations — `apps/os-gateway/supabase/migrations/` tree | **48 PASS / 0 FAIL** | **48 PASS / 0 FAIL** |

On the baseline the 30 FAILs are the point: the six F-14 money-trust vectors
(T01, T02a/b, T03, T04a, T04c) plus the checkout-boundary gaps (T10a/b/c,
T11a/c/d/e/f, T12a/b/c/d, T13, T14a/b, T15a/b, T16), the missing atomic
collection (T19a/b/c) and the guest money-trust gaps (T20a/b/c) are all live
there. The runner's hard-fail exit on the baseline is expected and correct.

Both migration trees are byte-identical (verified by `diff -rq` before the
runs; `build_fix.txt` and `build_fixapp.txt` each replay the full 88-file
chain to zero failures). The two trees are tracked separately upstream and
must be kept in sync manually.

SHA-256 of the evidence files:

```
0c43b17aff0777de9306d67acb157aa93ddfd375322157ae410182cb8335b539  build_baseline.txt
fa109c8db9c3bebcac7c373114d1cd427d7c4746ac84558f6d5e1ac0e8094c0a  build_fix.txt
7a105db3057f047b3429d4e1a276f158d46cc240b8e301c470d96520ae8693e6  build_fixapp.txt
3a993b5aea3c547c7440f199a42fe6d5917e7b372970b889192d65736f8a19da  tests_baseline.txt
a7ab92650a377d482a542a8f6a58fc00b06a9ddcf06d3ab42bcba798cc3d613d  tests_fix.txt
2406aaa9cadc6f412bcae909959d070bb03e7088742f66fbfe9957d1869f7d92  tests_fixapp.txt
03238dfe7cb4722b17505e7eb9da81d5dbca3c588e18cb4ee265ae9e314685c1  summary_baseline.txt
39c1f4da502053231241966045c9d13ea37ed1bf9a81bfdd131f8f098d30dee8  summary_baseline_rerun.txt
6da5f338cc341a7bf2ce0571de7e65e33c004793f99dc177290d16129122e797  summary_fix.txt
5ef98a9448bbaf4da992d41ffbf07002d49a8991c373dddce452a2e070705703  summary_fix_rerun.txt
098b20369460ec574762c59a22003591569f780a9c4674098a31a61fcd5ff6ae  summary_fixapp.txt
fc8523a9895d65439f60d1a54bc808f971a87641a70a8358f56d4f0ad57f5bdb  summary_fixapp_rerun.txt
```
