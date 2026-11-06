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
| T12a | — | finite-use coupon cannot be redeemed without a reservation | **FAIL** — redeemed with no reservation | PASS — `COUPON_RESERVATION_REQUIRED` |
| T12b | — | valid server-created reservation is linked to the order transactionally | **FAIL** — baseline RPC has no reservation parameter `[42883]` | PASS — linked atomically |
| T12c | — | committed use prevents another reservation beyond `max_uses` | **FAIL** — over-capacity reservation persisted | PASS — `COUPON_USAGE_LIMIT_REACHED` |
| T12d/e | — | expired reservation cannot be redeemed and frees capacity | **FAIL** (d) / PASS (e) | PASS |
| T13 | — | two sessions race for final coupon reservation; only one wins | **FAIL** — capacity exceeded | PASS — serialized, no over-reservation |
| T14a | — | cancel COD_PENDING order: release reservation without decrementing unrelated committed uses | **FAIL** — no coupon-aware cancel on baseline | PASS |
| T14b | — | collect COD then cancel: reverse exactly one committed coupon use | **FAIL** | PASS — exactly one use reversed |
| T15a/b | — | guest service-role path requires a finite-use reservation and links it transactionally | **FAIL** — guest limited-coupon bypass / no reservation parameter `[42883]` | PASS |
| T16 | — | COD collection undo reopens the coupon reservation and reverses escrow; recollection commits once | **FAIL** — no coupon-aware COD undo on baseline | PASS — reopened and recommitted exactly once |

T10–T16 were added after the original 17-verdict evidence was generated.
The evidence in `evidence/` has since been **regenerated from scratch for the
corrected branch head**: 35 verdicts per run, baseline **15 PASS / 20 FAIL**
(six F-14 money-trust vectors plus the checkout-boundary gaps live),
fix **35 PASS / 0 FAIL** — from the root migration tree and from the
`apps/os-gateway` tree copy, each run twice on the same disposable database.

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
the complete T01–T16 suite (35 verdicts per run; the runner hard-fails on any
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
| `wof14_base` | 87 pristine baseline migrations (base `902d900`, no fix) | **15 PASS / 20 FAIL** | **15 PASS / 20 FAIL** |
| `wof14_fix` | 88 migrations — root `supabase/migrations/` tree | **35 PASS / 0 FAIL** | **35 PASS / 0 FAIL** |
| `wof14_fixapp` | 88 migrations — `apps/os-gateway/supabase/migrations/` tree | **35 PASS / 0 FAIL** | **35 PASS / 0 FAIL** |

On the baseline the 20 FAILs are the point: the six F-14 money-trust vectors
(T01, T02a/b, T03, T04a, T04c) plus the checkout-boundary gaps (T10a/b/c,
T11a, T12a/b/c/d, T13, T14a/b, T15a/b, T16) are all live there. The runner's
hard-fail exit on the baseline is expected and correct.

Both migration trees are byte-identical (verified by `diff -rq` before the
runs; `build_fix.txt` and `build_fixapp.txt` each replay the full 88-file
chain to zero failures). The two trees are tracked separately upstream and
must be kept in sync manually.

SHA-256 of the evidence files:

```
73d38363e42fe1543d260df4e432e50fb917694b82055b926f35addc2daa4ed1  build_baseline.txt
59cbed2166309724f331980015696c15de4ca9d3a444c51fd3f70f4a6dd873df  build_fix.txt
9f084d0304678e506cf2626c370c698fa4dc3f02d04f4ce7db2e52c3f5cfeec6  build_fixapp.txt
c43a91975e2f1c34a2ba4bd50611959407408e5c220e4cc843669e3ef20bb48b  tests_baseline.txt
231013405d2b5e6a071ebf4965fd9d6c92974c82a032bcccc4f7b85871de143e  tests_fix.txt
01bf595d55b949b1a96cea5b05bb705c60de788bd0d52916b460912be283423f  tests_fixapp.txt
8477e3694b719dc8d11025af110c287eec136e54228aba72341f285103a3424f  summary_baseline.txt
7ba2cb34a1ddfa14b29b23165709569b7db3aba41b88dfe1062bf0cc4a61b818  summary_baseline_rerun.txt
ab8fb8685ca562b281d7930958193d9dcdd9dfeee56db0267b856515f23e20af  summary_fix.txt
8d5c5a5befdf01a630a96c609887e11c4113c03adb907ef89a6123046236a397  summary_fix_rerun.txt
618c698e58b1d4280e45fc93bba1e2e287e44d07994d0a09b8a846405379d031  summary_fixapp.txt
ce17772b53b37c5dba2ff03cfbcdc8f1febba726604a754c423b3da17f407c5d  summary_fixapp_rerun.txt
```
