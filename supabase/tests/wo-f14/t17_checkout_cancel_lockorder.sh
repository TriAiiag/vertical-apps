#!/usr/bin/env bash
# WO-F14 T17: deterministic lock-order proof for the checkout/cancellation family.
#
# The whole money-write family must share ONE lock discipline:
#     [orders] -> products (sorted by product_id) -> coupons -> coupon_reservations
# process_checkout / process_guest_checkout lock products (sorted) then coupon
# then reservation. cancel_order_and_restore_stock must therefore restore
# stock BEFORE taking the coupon row: a cancel that takes coupon -> products
# inverts the order and deadlocks a concurrent checkout sharing a product and
# a coupon (each holds what the other needs; PostgreSQL aborts one with 40P01).
#
# T17a: raw-lock mechanism proof (tree-independent).
#       Old interleaving (products->coupon vs coupon->products) MUST deadlock;
#       fixed interleaving (products->coupon on BOTH sides) MUST complete.
#       Expected: PASS on baseline AND fix (it proves the mechanism, not the
#       installed function).
# T17b: real-function proof. Session A holds the checkout lock sequence
#       (product row first), session B calls the REAL cancel_order_and_
#       restore_stock on an order carrying that product and coupon.
#       Expected: PASS on baseline (old cancel takes no coupon locks),
#                 FAIL on a cancel that locks coupon before products,
#                 PASS on the fixed cancel (products before coupon).
set -uo pipefail
cd "$(dirname "$0")"
: "${PGDATABASE:?set PGDATABASE}"

OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
PRODUCT='33333333-3333-3333-3333-333333333336'
COUPON='WOF14DEADLK'
ORDER_TABLE='wof14_t17_orders'   # order ids minted by the setup, consumed here

# ---------------------------------------------------------------- setup -----
psql -X -q -v ON_ERROR_STOP=1 <<SQL
CREATE TABLE IF NOT EXISTS wof14_barrier (k TEXT PRIMARY KEY, v TEXT, at TIMESTAMPTZ DEFAULT NOW());
TRUNCATE wof14_barrier;
SQL

# The T17b order (coupon-bearing, CANCELABLE, holding PRODUCT) is minted by
# t17_setup.sql (run from run_all.sh before this script). Read its id + the
# coupon id here.
ORDER_ID=$(psql -X -q -A -t -c "SELECT detail FROM wof14_calls WHERE key='wof14-t17-order' AND status='SUCCEEDED'")
COUPON_ID=$(psql -X -q -A -t -c "SELECT id FROM public.coupons WHERE code='$COUPON'")
if [ -z "$ORDER_ID" ] || [ -z "$COUPON_ID" ]; then
    echo "VERDICT|T17b|FAIL|setup did not mint the coupon-bearing order (order=$ORDER_ID coupon=$COUPON_ID)"
    echo "VERDICT|T17a|FAIL|setup incomplete — cannot run mechanism proof"
    exit 0
fi

# ------------------------------------------------- T17a: mechanism proof ----
# Session OLD-B mimics the DEFECT order: order -> coupon -> products.
cat > "$OUT/old_b.sql" <<SQL
-- Session OLD-B mimics the DEFECT order: order -> coupon -> products.
-- pid published AUTOCOMMITTED (before BEGIN) so the counterpart can observe.
INSERT INTO wof14_barrier VALUES ('t17-old-b-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.orders WHERE id='$ORDER_ID' FOR UPDATE;
SELECT 1 FROM public.coupons WHERE id='$COUPON_ID' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_pid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t17-old-a-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: OLD-A never published its pid (fail-closed, WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_pid FROM wof14_barrier WHERE k='t17-old-a-pid';
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
                WHERE l.pid = v_pid AND c.relname = 'products'
                  AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: OLD-A never observed holding the products lock - the interleave was NOT proven (fail-closed, WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
UPDATE public.products SET updated_at=NOW() WHERE id='$PRODUCT';
COMMIT;
SQL
# Session OLD-A mimics checkout: products -> coupon.
cat > "$OUT/old_a.sql" <<SQL
-- Session OLD-A mimics checkout: products -> coupon.
INSERT INTO wof14_barrier VALUES ('t17-old-a-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_pid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t17-old-b-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: OLD-B never published its pid (fail-closed, WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_pid FROM wof14_barrier WHERE k='t17-old-b-pid';
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
                WHERE l.pid = v_pid AND c.relname = 'coupons'
                  AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: OLD-B never observed holding the coupons lock - the interleave was NOT proven (fail-closed, WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
SELECT 1 FROM public.coupons WHERE id='$COUPON_ID' FOR UPDATE;
COMMIT;
SQL
psql -X -q -f "$OUT/old_a.sql" > "$OUT/old_a.out" 2>&1 &
A1=$!
psql -X -q -f "$OUT/old_b.sql" > "$OUT/old_b.out" 2>&1 &
B1=$!
wait "$A1" || true
wait "$B1" || true
OLD_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/old_a.out" "$OUT/old_b.out" | awk -F: '{s+=$2} END{print s+0}')
# Review round 6 (finding 3): session death (barrier timeout/error) invalidates.
MECH_ERR=$(grep -c 'BARRIER TIMEOUT' "$OUT/old_a.out" "$OUT/old_b.out" "$OUT/fixed_a.out" "$OUT/fixed_b.out" | awk -F: '{s+=$2} END{print s+0}')

# Session FIXED-B mimics the FIXED order: order -> products -> coupon.
cat > "$OUT/fixed_b.sql" <<SQL
-- Session FIXED-B mimics the FIXED order: order -> products -> coupon.
INSERT INTO wof14_barrier VALUES ('t17-fixed-b-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.orders WHERE id='$ORDER_ID' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_pid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t17-fixed-a-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: FIXED-A never published its pid (fail-closed, WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_pid FROM wof14_barrier WHERE k='t17-fixed-a-pid';
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
                WHERE l.pid = v_pid AND c.relname = 'products'
                  AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: FIXED-A never observed holding the products lock - the interleave was NOT proven (fail-closed, WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
SELECT 1 FROM public.coupons WHERE id='$COUPON_ID' FOR UPDATE;
COMMIT;
SQL
cat > "$OUT/fixed_a.sql" <<SQL
-- Session FIXED-A: products -> coupon (the shared discipline: products
-- BEFORE coupons, so the two sessions can only serialize, never deadlock).
INSERT INTO wof14_barrier VALUES ('t17-fixed-a-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_pid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t17-fixed-b-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: FIXED-B never published its pid (fail-closed, WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_pid FROM wof14_barrier WHERE k='t17-fixed-b-pid';
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
                WHERE l.pid = v_pid AND c.relname = 'orders'
                  AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: FIXED-B never observed holding the orders lock - the interleave was NOT proven (fail-closed, WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
SELECT 1 FROM public.coupons WHERE id='$COUPON_ID' FOR UPDATE;
COMMIT;
SQL
psql -X -q -f "$OUT/fixed_a.sql" > "$OUT/fixed_a.out" 2>&1 &
A2=$!
psql -X -q -f "$OUT/fixed_b.sql" > "$OUT/fixed_b.out" 2>&1 &
B2=$!
wait "$A2" || true
wait "$B2" || true
FIXED_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/fixed_a.out" "$OUT/fixed_b.out" | awk -F: '{s+=$2} END{print s+0}')

if [ "$OLD_DL" -ge 1 ] && [ "$FIXED_DL" -eq 0 ] && [ "$MECH_ERR" -eq 0 ]; then
    echo "VERDICT|T17a|PASS|coupon->products inversion deadlocks; shared products->coupon order does not (old_dl=$OLD_DL fixed_dl=$FIXED_DL)"
else
    echo "VERDICT|T17a|FAIL|mechanism proof unexpected or session error: old_dl=$OLD_DL fixed_dl=$FIXED_DL session_errors=$MECH_ERR"
fi

# --------------------------------------------- T17b: real-function proof ----
psql -X -q -v ON_ERROR_STOP=1 -c "TRUNCATE wof14_barrier;"
# Session B: register its pid, then call the REAL cancel RPC (autocommit).
cat > "$OUT/real_b.sql" <<SQL
INSERT INTO wof14_barrier VALUES ('b-pid', pg_backend_pid()::text);
SELECT public.cancel_order_and_restore_stock('$ORDER_ID');
SQL
# Session A: hold the checkout lock sequence — product first, then (once B is
# observed blocked) the coupon — exactly what process_checkout's first pass
# and coupon section do.
cat > "$OUT/real_a.sql" <<SQL
BEGIN;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_bpid BIGINT;
BEGIN
  SELECT v::bigint INTO v_bpid FROM wof14_barrier WHERE k='b-pid';
  IF v_bpid IS NULL THEN
    v_ok := FALSE;
    FOR i IN 1..200 LOOP
      IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='b-pid') THEN v_ok := TRUE; EXIT; END IF;
      PERFORM pg_sleep(0.05);
    END LOOP;
    IF NOT v_ok THEN
      RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within the poll window - the interleave/readiness was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
    END IF;
    SELECT v::bigint INTO v_bpid FROM wof14_barrier WHERE k='b-pid';
  END IF;
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid=v_bpid AND wait_event_type='Lock') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
SELECT 1 FROM public.coupons WHERE id='$COUPON_ID' FOR UPDATE;
COMMIT;
SQL
psql -X -q -f "$OUT/real_a.sql" > "$OUT/real_a.out" 2>&1 &
A3=$!
psql -X -q -f "$OUT/real_b.sql" > "$OUT/real_b.out" 2>&1 &
B3=$!
wait "$A3" || true
wait "$B3" || true

REAL_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/real_a.out" "$OUT/real_b.out" | awk -F: '{s+=$2} END{print s+0}')
# Review round 6 (finding 3): session death (barrier timeout/error) invalidates.
REAL_ERR=$(grep -c 'BARRIER TIMEOUT' "$OUT/real_a.out" "$OUT/real_b.out" | awk -F: '{s+=$2} END{print s+0}')
CANCELLED=$(psql -X -q -A -t -c "SELECT count(*) FROM public.orders WHERE id='$ORDER_ID' AND status='CANCELLED'")
STOCK=$(psql -X -q -A -t -c "SELECT available_quantity FROM public.products WHERE id='$PRODUCT'")
CANCEL_OK=$(grep -c '"success": *true\|"success":true' "$OUT/real_b.out")

echo "NOTICE: T17b interleave: deadlocks=$REAL_DL cancelled=$CANCELLED stock=$STOCK cancel_ok=$CANCEL_OK"

if [ "$REAL_DL" -eq 0 ] && [ "$REAL_ERR" -eq 0 ] && [ "$CANCELLED" = "1" ] && [ "$CANCEL_OK" -ge 1 ]; then
    echo "VERDICT|T17b|PASS|real cancel completes under the checkout lock sequence without deadlock (stock=$STOCK)"
else
    echo "VERDICT|T17b|FAIL|checkout/cancel lock inversion deadlock observed: deadlocks=$REAL_DL cancelled_rows=$CANCELLED cancel_ok=$CANCEL_OK"
    cat "$OUT/real_a.out" "$OUT/real_b.out"
fi
