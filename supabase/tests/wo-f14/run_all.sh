#!/usr/bin/env bash
# WO-F14 regression suite — runner.
#
# Usage (any PostgreSQL database that carries the migration chain, with the
# Supabase roles present — e.g. a Supabase STAGING project, or the local
# vanilla-PG harness below):
#
#   PGHOST=... PGPORT=5432 PGUSER=postgres PGDATABASE=wof14 bash run_all.sh
#
# Against Supabase staging, use the session pooler URI and the postgres role.
# DO NOT RUN AGAINST PRODUCTION: the suite writes orders, customers, coupons
# and stock movements.
#
# Each test emits one or more "VERDICT|<id>|PASS|<detail>" NOTICE lines.
# On the vulnerable baseline (main @ 902d900, before migration
# 20261106000000_wo_f14_checkout_money_trust.sql) these verdicts FAIL:
# the six F-14 money-trust vectors T01, T02a, T02b, T03, T04a, T04c, plus
# the checkout-boundary gaps T10a/b/c, T11a/c/d/e/f, T12a/b/c/d, T13,
# T14a/b, T15a/b, T16, T19a/b/c, T20a/b/c (tip ceiling, quantity/cart
# bounds, unit-aware quantities across every supported unit, coupon
# reservation capacity and lifecycle, guest-path and COD-undo coupon safety,
# atomic COD collection, guest money-trust boundary). With the fix all 60
# verdicts PASS. Behaviour tests T04b, T05*, T06, T07, T08*, T09*, T10d/e,
# T11b, T12e, T17a/b, T20d PASS on BOTH trees (T17b also passes on baseline:
# the old baseline cancel takes no coupon locks; the inversion was introduced
# and fixed within this branch — deterministic pre-fix reproduction in the PR
# evidence). Chair-review round 3 additions: T14c (COD refund lane), T19d
# (collection stage guard), T20e (canonical guest line persistence) and
# T21a..T21f2 (atomic Razorpay capture, reconciliation replay, underpayment
# and invalid-reservation refusals, rail/cancelled guards); T13 is now
# barrier-coordinated (overlap-observing) and T14b asserts the refused-cancel
# state with payment/escrow/coupon artefacts intact. Review round 4
# additions: T22a/T22b (guest<->authenticated customer-before-product lock
# order; the guest-side inversion was introduced and fixed within this
# branch — deterministic pre-fix reproduction in the PR evidence). Review
# round 5 additions: T23a/T23b (existing-customer<->guest lock order — the
# authenticated branch for an ALREADY-LINKED customer now locks the customer
# row before the product loop, closing the last customer<->product cycle;
# and the product sort key is uuid-typed so mixed-case payload hex cannot
# invert lock order. The existing-customer inversion was introduced and
# fixed within this branch — deterministic pre-fix reproduction in the PR
# evidence). Review round 7 additions: T16b (undo against an ALREADY-RELEASED
# escrow hold fails closed with farmer_already_paid BEFORE mutating
# payment/coupon/escrow state — GPT r256 residual 1; the pre-fix RPC
# reported success=true while leaving a COD_PENDING order against the
# RELEASED hold).
#
# The suite is RERUN-SAFE: fixtures mint a per-run idempotency-key nonce and
# reset fixture stock, so repeated invocations against the same test database
# produce identical verdicts. Requires psql on PATH.
set -uo pipefail
cd "$(dirname "$0")"

: "${PGDATABASE:?set PGDATABASE (and PGHOST/PGPORT/PGUSER/PGPASSWORD as needed)}"

LOG="run_all_$$.log"
: > "$LOG"

psql -X -q -v ON_ERROR_STOP=1 -f fixtures.sql >> "$LOG" 2>&1 \
    || { echo "fixtures FAILED — see $LOG"; exit 1; }

for t in t01_one_paise_total.sql t02_tampered_prices.sql t03_forced_paid.sql \
         t04_money_inputs.sql t05_legit_checkout.sql t06_idempotency.sql \
         t08_unauthorized.sql t09_guest_paths.sql t10_database_bounds.sql \
         t11_unit_quantities.sql t12_coupon_reservations.sql \
         t14_coupon_cancel_lifecycle.sql t15_guest_coupon_reservation.sql \
         t16_cod_undo_coupon.sql t16b_cod_undo_released_hold.sql t19_collect_cod_atomicity.sql \
         t20_guest_trust_boundary.sql t21_razorpay_capture_atomicity.sql \
         t24_guest_mixed_cart.sql; do
    psql -X -q -v ON_ERROR_STOP=1 -f "$t" >> "$LOG" 2>&1 || true
done
bash t07_concurrency.sh >> "$LOG" 2>&1
bash t13_coupon_reservation_concurrency.sh >> "$LOG" 2>&1
# T17 (deterministic checkout-vs-cancel lock-order proof) needs its fixture
# order minted first; the setup file is rerun-safe (per-run nonce key).
psql -X -q -v ON_ERROR_STOP=1 -f t17_setup.sql >> "$LOG" 2>&1 || true
bash t17_checkout_cancel_lockorder.sh >> "$LOG" 2>&1
# T22 (deterministic guest<->authenticated customer/product lock-order proof)
# is self-contained: it mints its own guest customer row and uses the suite
# nonce for its idempotency key.
bash t22_guest_auth_lockorder.sh >> "$LOG" 2>&1
# T23 (deterministic existing-customer<->guest lock-order proof + product
# sort-key mechanism proof) is self-contained: it mints its own linked
# customer + auth.users row and sort-key fixture products, and uses the
# suite nonce for its idempotency key.
bash t23_existing_customer_lockorder.sh >> "$LOG" 2>&1

echo ""
echo "===== WO-F14 regression suite — db=${PGDATABASE} ====="
grep -oE 'VERDICT\|[A-Za-z0-9]+\|(PASS|FAIL)\|.*' "$LOG" | sed 's/VERDICT|//' \
    | awk -F'|' '{printf "%-6s %-5s %s\n", $1, $2, substr($0, index($0,$3))}'
echo "===================================================="
PASS_COUNT=$(grep -cE 'VERDICT\|[A-Za-z0-9]+\|PASS' "$LOG" || true)
FAIL_COUNT=$(grep -cE 'VERDICT\|[A-Za-z0-9]+\|FAIL' "$LOG" || true)
TOTAL_COUNT=$((PASS_COUNT + FAIL_COUNT))
EXPECTED_COUNT=66
echo "summary: $PASS_COUNT PASS / $FAIL_COUNT FAIL (log: $LOG)"
if [ "$TOTAL_COUNT" -ne "$EXPECTED_COUNT" ]; then
    echo "FAIL: expected $EXPECTED_COUNT verdicts, observed $TOTAL_COUNT — one or more test files may not have emitted a verdict."
    exit 1
fi
if [ "$FAIL_COUNT" -ne 0 ]; then
    echo "FAIL: regression suite reported $FAIL_COUNT failing verdict(s)."
    exit 1
fi
echo "PASS: all $EXPECTED_COUNT expected regression verdicts emitted and passed."
