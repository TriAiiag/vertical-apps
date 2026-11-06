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
| T10a/e | — | tip bounds: 5001 paise rejected; 5000 accepted | pending new run | pending new run |
| T10b/c | — | quantity maximum 1000 and cart maximum 50 lines | pending new run | pending new run |
| T10d | — | quarter-kilogram quantity remains accepted | pending new run | pending new run |
| T11a/b | — | 0.25 bunch rejected; one whole bunch accepted | pending new run | pending new run |
| T12a | — | finite-use coupon cannot be redeemed without a reservation | pending new run | pending new run |
| T12b | — | valid server-created reservation is linked to the order transactionally | pending new run | pending new run |
| T12c | — | committed use prevents another reservation beyond `max_uses` | pending new run | pending new run |
| T12d/e | — | expired reservation cannot be redeemed and frees capacity | pending new run | pending new run |
| T13 | — | two sessions race for final coupon reservation; only one wins | pending new run | pending new run |
| T14a | — | cancel COD_PENDING order: release reservation without decrementing unrelated committed uses | pending new run | pending new run |
| T14b | — | collect COD then cancel: reverse exactly one committed coupon use | pending new run | pending new run |
| T15a/b | — | guest service-role path requires a finite-use reservation and links it transactionally | pending new run | pending new run |
| T16 | — | COD collection undo reopens the coupon reservation and reverses escrow; recollection commits once | pending new run | pending new run |

T10–T16 were added after the original 17-verdict evidence was generated.
Their presence in the repository is **not yet proof that they pass**. Do not
use the historical 17 PASS / 0 FAIL result as a result for the current branch
head. Regenerate the full baseline/fix evidence after running the updated
suite against both migration chains.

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

The committed `evidence/` logs are historical evidence for the original
T01–T09 suite only: PostgreSQL 17.11 with a platform shim, not a live
Supabase/PostgREST integration run. They recorded baseline 11 PASS / 6 FAIL
and the then-current fix 17 PASS / 0 FAIL, with rerun checks. Since T10–T15
and the additional checkout hardening were added later, those historical
logs do **not** validate the current branch head.

A fresh run of the complete current suite is required. On the fixed branch,
all 35 expected verdicts (including T16) should pass. On the baseline, the
newly added regressions are expected to expose the missing protections. Do
not update the evidence hashes or claim current completion until the exact
current root and app migration copies have both been replayed and the full
suite has been run twice on the same disposable databases.

SHA-256 of the evidence files:

```
283bb7b36bc76f8b488cd9594879141e6b4bc75db46fd56e75f3597a4f7c7f32  build_baseline.txt
b48f922a35dbd5b90592230cad676606c2bdee701c911c0273f7dddc1e603ab6  build_fix.txt
5a844f690a6ca2dda256443e688250687608d2b4da8b5489d4906e0d3952f24f  tests_baseline.txt
650da063d016115926d419472818eb5f9ded26319a6121acf5bbab29f036288a  tests_fix.txt
fafe80c23c2cdd8ac86ee7daaa818a3b80b1ea48b4494be0ba9fd90536951892  summary_baseline.txt
2b596380e2dfc3cc7dd7f7ce3941a45e2b38c3f3771c65c4de42939b7245e270  summary_fix.txt
e09ec4c0abbcc79a11cfdee6817aa7a87aa0f10d0756bc8e1541be15b053a1dd  summary_baseline_rerun.txt
100fd97216b0c71c87bde4381ae77413e1d8de45ee3af969f6163969ab88c57d  summary_fix_rerun.txt
```
