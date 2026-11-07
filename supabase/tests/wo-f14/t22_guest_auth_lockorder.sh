#!/usr/bin/env bash
# WO-F14 T22: deterministic guest<->authenticated customer/product lock-order proof.
#
# The whole checkout family must share ONE lock discipline:
#     customer -> products (sorted by product_id) -> coupons -> reservations
# process_checkout (the authenticated FIRST-checkout path) upserts the
# customer row — ON CONFLICT (phone_number) DO UPDATE takes the row lock —
# BEFORE locking product rows. process_guest_checkout previously locked
# products FIRST and upserted the customer LAST, so a guest checkout racing
# an authenticated first checkout on the SAME phone and the SAME product
# deadlocks: the guest holds the product and wants the customer; the
# authenticated path holds the customer and wants the product; PostgreSQL
# aborts one with 40P01.
#
# T22a: raw-lock mechanism proof (tree-independent).
#       OLD guest order (products->customer) vs authenticated order
#       (customer->products) MUST deadlock; the shared customer-first order
#       MUST complete. Expected: PASS on any tree (it proves the mechanism).
# T22b: real-function proof. Session A holds the authenticated first-checkout
#       lock sequence (customer row first, then product once B is observed
#       blocked); session B calls the REAL process_guest_checkout for the
#       same phone and product.
#       Expected: FAIL on the pre-fix guest (products-first) — a deadlock is
#       observed and the guest order is NOT persisted; PASS on the fixed
#       guest (customer-first) — B queues at the customer lock, A completes,
#       B completes, order persisted, stock decremented exactly once.
set -uo pipefail
cd "$(dirname "$0")"
: "${PGDATABASE:?set PGDATABASE}"

OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
PRODUCT='33333333-3333-3333-3333-333333333331'   # Tomatoes, 5000 paise/kg
PHONE='+919000000722'
NONCE=$(psql -X -q -A -t -c "SELECT nonce FROM wof14_run")
if [ -z "$NONCE" ]; then
    echo "VERDICT|T22a|FAIL|suite nonce missing (run via run_all.sh)"
    echo "VERDICT|T22b|FAIL|suite nonce missing (run via run_all.sh)"
    exit 0
fi
IDEM="wof14-t22-$NONCE"

# ---------------------------------------------------------------- setup -----
psql -X -q -v ON_ERROR_STOP=1 <<SQL
CREATE TABLE IF NOT EXISTS wof14_barrier (k TEXT PRIMARY KEY, v TEXT, at TIMESTAMPTZ DEFAULT NOW());
TRUNCATE wof14_barrier;
-- The "existing guest customer": the phone already has a customer row with
-- no user_id, so BOTH paths contend for the SAME row (guest via the upsert,
-- authenticated via its ON CONFLICT DO UPDATE first-checkout branch).
INSERT INTO public.customers (full_name, phone_number, address, status, user_id)
VALUES ('T22 Guest', '$PHONE', 'T22 Lane', 'active', NULL)
ON CONFLICT (phone_number) DO NOTHING;
SQL

# ------------------------------------------------- T22a: mechanism proof ----
# OLD-B mimics the DEFECT guest order: products -> customer.
cat > "$OUT/old_b.sql" <<SQL
BEGIN;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
INSERT INTO wof14_barrier VALUES ('old-b-ready','1') ON CONFLICT (k) DO UPDATE SET v='1';
DO \$\$
BEGIN
  FOR i IN 1..200 LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM wof14_barrier WHERE k='old-a-ready');
    PERFORM pg_sleep(0.05);
  END LOOP;
END
\$\$;
SELECT 1 FROM public.customers WHERE phone_number='$PHONE' FOR UPDATE;
COMMIT;
SQL
# OLD-A mimics the authenticated order: customer -> products.
cat > "$OUT/old_a.sql" <<SQL
BEGIN;
SELECT 1 FROM public.customers WHERE phone_number='$PHONE' FOR UPDATE;
INSERT INTO wof14_barrier VALUES ('old-a-ready','1') ON CONFLICT (k) DO UPDATE SET v='1';
DO \$\$
BEGIN
  FOR i IN 1..200 LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM wof14_barrier WHERE k='old-b-ready');
    PERFORM pg_sleep(0.05);
  END LOOP;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
COMMIT;
SQL
psql -X -q -f "$OUT/old_a.sql" > "$OUT/old_a.out" 2>&1 &
A1=$!
psql -X -q -f "$OUT/old_b.sql" > "$OUT/old_b.out" 2>&1 &
B1=$!
wait "$A1" || true
wait "$B1" || true
OLD_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/old_a.out" "$OUT/old_b.out" | awk -F: '{s+=$2} END{print s+0}')

# FIXED pair: BOTH sides take customer first. Session A holds customer, then
# locks the product only once B is observed BLOCKED on the customer lock.
cat > "$OUT/fixed_b.sql" <<SQL
DO \$\$
BEGIN
  FOR i IN 1..400 LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM wof14_barrier WHERE k='fixed-a-ready');
    PERFORM pg_sleep(0.05);
  END LOOP;
END
\$\$;
INSERT INTO wof14_barrier VALUES ('fixed-b-pid', pg_backend_pid()::text);
BEGIN;
SELECT 1 FROM public.customers WHERE phone_number='$PHONE' FOR UPDATE;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
COMMIT;
SQL
cat > "$OUT/fixed_a.sql" <<SQL
BEGIN;
SELECT 1 FROM public.customers WHERE phone_number='$PHONE' FOR UPDATE;
INSERT INTO wof14_barrier VALUES ('fixed-a-ready','1') ON CONFLICT (k) DO UPDATE SET v='1';
DO \$\$
DECLARE v_bpid BIGINT;
BEGIN
  SELECT v::bigint INTO v_bpid FROM wof14_barrier WHERE k='fixed-b-pid';
  IF v_bpid IS NULL THEN
    FOR i IN 1..400 LOOP
      EXIT WHEN EXISTS (SELECT 1 FROM wof14_barrier WHERE k='fixed-b-pid');
      PERFORM pg_sleep(0.05);
    END LOOP;
    SELECT v::bigint INTO v_bpid FROM wof14_barrier WHERE k='fixed-b-pid';
  END IF;
  FOR i IN 1..400 LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM pg_stat_activity
                       WHERE pid=v_bpid AND wait_event_type='Lock');
    PERFORM pg_sleep(0.05);
  END LOOP;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
COMMIT;
SQL
psql -X -q -f "$OUT/fixed_a.sql" > "$OUT/fixed_a.out" 2>&1 &
A2=$!
psql -X -q -f "$OUT/fixed_b.sql" > "$OUT/fixed_b.out" 2>&1 &
B2=$!
wait "$A2" || true
wait "$B2" || true
FIXED_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/fixed_a.out" "$OUT/fixed_b.out" | awk -F: '{s+=$2} END{print s+0}')

if [ "$OLD_DL" -ge 1 ] && [ "$FIXED_DL" -eq 0 ]; then
    echo "VERDICT|T22a|PASS|products->customer vs customer->products inversion deadlocks; shared customer-first order does not (old_dl=$OLD_DL fixed_dl=$FIXED_DL)"
else
    echo "VERDICT|T22a|FAIL|mechanism proof unexpected: old_dl=$OLD_DL fixed_dl=$FIXED_DL"
    cat "$OUT/old_a.out" "$OUT/old_b.out" "$OUT/fixed_a.out" "$OUT/fixed_b.out"
fi

# --------------------------------------------- T22b: real-function proof ----
psql -X -q -v ON_ERROR_STOP=1 -c "TRUNCATE wof14_barrier;" || true
STOCK_BEFORE=$(psql -X -q -A -t -c "SELECT available_quantity FROM public.products WHERE id='$PRODUCT'")
# Session B: wait for A's customer lock, register pid, call the REAL guest RPC.
cat > "$OUT/real_b.sql" <<SQL
DO \$\$
BEGIN
  FOR i IN 1..400 LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM wof14_barrier WHERE k='real-a-ready');
    PERFORM pg_sleep(0.05);
  END LOOP;
END
\$\$;
INSERT INTO wof14_barrier VALUES ('real-b-pid', pg_backend_pid()::text);
SELECT public.process_guest_checkout(
    p_customer_name := 'T22 Guest', p_customer_phone := '$PHONE',
    p_customer_address := 'T22 Lane', p_total_amount := 5000, p_farmer_tip := 0,
    p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
    p_idempotency_key := '$IDEM',
    p_items := '[{"product_id":"$PRODUCT","quantity":1,"price_locked":5000,"name":"Tomatoes"}]');
SQL
# Session A: hold the authenticated first-checkout lock sequence — customer
# row first, then the product once B is observed blocked on the customer.
cat > "$OUT/real_a.sql" <<SQL
BEGIN;
SELECT 1 FROM public.customers WHERE phone_number='$PHONE' FOR UPDATE;
INSERT INTO wof14_barrier VALUES ('real-a-ready','1') ON CONFLICT (k) DO UPDATE SET v='1';
DO \$\$
DECLARE v_bpid BIGINT;
BEGIN
  SELECT v::bigint INTO v_bpid FROM wof14_barrier WHERE k='real-b-pid';
  IF v_bpid IS NULL THEN
    FOR i IN 1..400 LOOP
      EXIT WHEN EXISTS (SELECT 1 FROM wof14_barrier WHERE k='real-b-pid');
      PERFORM pg_sleep(0.05);
    END LOOP;
    SELECT v::bigint INTO v_bpid FROM wof14_barrier WHERE k='real-b-pid';
  END IF;
  FOR i IN 1..400 LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM pg_stat_activity
                       WHERE pid=v_bpid AND wait_event_type='Lock');
    PERFORM pg_sleep(0.05);
  END LOOP;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
COMMIT;
SQL
psql -X -q -A -t -f "$OUT/real_a.sql" > "$OUT/real_a.out" 2>&1 &
A3=$!
psql -X -q -A -t -f "$OUT/real_b.sql" > "$OUT/real_b.out" 2>&1 &
B3=$!
wait "$A3" || true
wait "$B3" || true

REAL_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/real_a.out" "$OUT/real_b.out" | awk -F: '{s+=$2} END{print s+0}')
ORDER_ID=$(psql -X -q -A -t -c "SELECT id FROM public.orders WHERE idempotency_key='$IDEM'")
STOCK_AFTER=$(psql -X -q -A -t -c "SELECT available_quantity FROM public.products WHERE id='$PRODUCT'")
STOCK_DELTA=$(awk -v a="$STOCK_BEFORE" -v b="$STOCK_AFTER" 'BEGIN{printf "%.2f", a-b}')
RPC_OK=$(grep -cE '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' "$OUT/real_b.out")

echo "NOTICE: T22b interleave: deadlocks=$REAL_DL order=${ORDER_ID:-none} rpc_ok=$RPC_OK stock_delta=$STOCK_DELTA"

if [ "$REAL_DL" -eq 0 ] && [ -n "$ORDER_ID" ] && [ "$RPC_OK" -ge 1 ] && [ "$STOCK_DELTA" = "1.00" ]; then
    echo "VERDICT|T22b|PASS|real guest checkout completes under the authenticated customer-first lock sequence without deadlock (stock_delta=$STOCK_DELTA)"
else
    echo "VERDICT|T22b|FAIL|guest<->authenticated lock inversion observed: deadlocks=$REAL_DL order=${ORDER_ID:-none} rpc_ok=$RPC_OK stock_delta=$STOCK_DELTA"
    cat "$OUT/real_a.out" "$OUT/real_b.out"
fi
