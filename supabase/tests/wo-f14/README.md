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

The authenticated execution context is real: every attack test runs
`SET ROLE authenticated` with `request.jwt.claims` / `request.jwt.claim.sub`
set exactly the way PostgREST sets them after JWT verification, and calls
the RPC directly — the F-14 attack path.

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
in `evidence/` was produced (PostgreSQL 17.11, portable Debian debs).

**Never run against production** — the suite writes orders, customers,
coupons and stock movements.

## Evidence

`evidence/` contains the verbatim logs of the qualifying runs (tracked as
`.txt` because the repo ignores `*.log`): `build_baseline.txt` /
`tests_baseline.txt` (87 pristine migrations at main `902d900` — **11 PASS /
6 FAIL**, the six security tests failing exactly as F-14 predicts) and
`build_fix.txt` / `tests_fix.txt` (88 migrations including the fix —
**17 PASS / 0 FAIL**). The same suite, byte-identical, was used for both
runs.

SHA-256 of the evidence files:

```
db393d7d80a3d484bb830b74d5a3f31956f9378f237f6683bca243a6ab308812  build_baseline.txt
aecc54c2689ac0337c56f5d5c8b5fa3e350addc98e059311b76974ef253745b0  build_fix.txt
f5463693d766c831040f4cd5fb50b8fe1149d47b1fe714a37d39eef96e653521  tests_baseline.txt
da936513297dfa5d8c49b3311a1dcbac850b2b1972dc6cc6fd0d239db035ba8c  tests_fix.txt
```
