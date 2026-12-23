#!/usr/bin/env bash
# WO-F14 T23: deterministic existing-customer<->guest lock-order proof
# (review round 5 — r254 battery NF-1/NF-2).
#
# Round 4 (16b9f87) made the GUEST path customer-first, but the
# authenticated process_checkout branch for an ALREADY-LINKED customer
# (user_id present) read the customer row with a plain SELECT (no lock)
# and only touched customers again at the counters UPDATE — AFTER the
# product loop. Guest (customer-first) x authenticated-existing-customer
# (products-first) on the SAME phone and product is still a customer<->
# product deadlock: the authenticated session dies with 40P01 mid-checkout.
#
# T23a: real-function proof. Session A calls the REAL process_checkout as
#       an authenticated user whose customer row ALREADY exists (linked).
#       Session B mimics the guest sequence (customer row first, then the
#       product) and takes the product only once A is observed blocked.
#       Coordination is deterministic and barrier-free: published pids are
#       committed rows (visible), readiness is observed through pg_locks
#       (granted RowShareLock on the table) and blocking through
#       pg_stat_activity (wait_event_type='Lock') — both system views,
#       unaffected by transaction isolation.
#       Expected on the pre-fix head (16b9f87): FAIL — a deadlock is
#       observed (A blocks on the customer row while holding the product;
#       B then blocks on the product).
#       Expected on the fixed head: PASS — A queues at the customer lock
#       BEFORE taking any other lock, B completes, A completes; the order
#       is persisted and stock is decremented exactly once.
# T23b: mechanism proof for the product sort key (NF-2). The migration's
#       ORDER BY must sort by the UUID value, not the raw JSON text of
#       product_id: 'B1B1...' (uppercase hex, same UUID as 'b1b1...')
#       text-sorts BEFORE 'a1a1...' while canonical 'b1b1...' sorts AFTER
#       it, so two sessions whose payloads differ only in case lock the
#       same two products in OPPOSITE orders and deadlock. Expected: the
#       text-keyed inversion deadlocks; the shared uuid-keyed order does
#       not. PASS on any tree (it proves the mechanism the ::UUID cast
#       removes).
set -uo pipefail
cd "$(dirname "$0")"
: "${PGDATABASE:?set PGDATABASE}"

OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
PRODUCT='33333333-3333-3333-3333-333333333331'   # Tomatoes, 5000 paise/kg
YA='a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1'        # T23b low product
XB='b1b1b1b1-b1b1-b1b1-b1b1-b1b1b1b1b1b1'        # T23b high product
XB_UC='B1B1B1B1-B1B1-B1B1-B1B1-B1B1B1B1B1B1'     # same UUID, uppercase hex
PHONE='+919000000723'
AUTH_USER='44444444-4444-4444-4444-444444444401'
NONCE=$(psql -X -q -A -t -c "SELECT nonce FROM wof14_run")
if [ -z "$NONCE" ]; then
    echo "VERDICT|T23a|FAIL|suite nonce missing (run via run_all.sh)"
    echo "VERDICT|T23b|FAIL|suite nonce missing (run via run_all.sh)"
    exit 0
fi
IDEM="wof14-t23-$NONCE"

# ---------------------------------------------------------------- setup -----
psql -X -q -v ON_ERROR_STOP=1 <<SQL
CREATE TABLE IF NOT EXISTS wof14_barrier (k TEXT PRIMARY KEY, v TEXT, at TIMESTAMPTZ DEFAULT NOW());
TRUNCATE wof14_barrier;
-- The EXISTING linked customer: user_id already set, so process_checkout's
-- initial lookup FINDS the row (no upsert branch) — this is the leg T22
-- did not cover.
INSERT INTO auth.users (id, phone, raw_user_meta_data)
VALUES ('$AUTH_USER', '$PHONE', '{"full_name": "T23 Linked Buyer"}')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.customers (full_name, phone_number, address, status, user_id)
VALUES ('T23 Linked Buyer', '$PHONE', 'T23 Lane', 'active', '$AUTH_USER')
ON CONFLICT (phone_number) DO NOTHING;
-- T23b fixture products: two rows whose UUID and canonical-lowercase-text
-- orders agree (YA < XB) but whose MIXED-CASE text order inverts
-- ('B1...' < 'a1...').
INSERT INTO products (id, farmer_id, name, price_per_unit, unit,
                      available_quantity, stock_available, is_active, category)
VALUES ('$YA', '22222222-2222-2222-2222-222222222222', 'T23 Sort Low', 1000, 'kg', 50.00, true, true, 'test'),
       ('$XB', '22222222-2222-2222-2222-222222222222', 'T23 Sort High', 1000, 'kg', 50.00, true, true, 'test')
ON CONFLICT (id) DO NOTHING;
SQL

# --------------------------------------------- T23a: real-function proof ----
STOCK_BEFORE=$(psql -X -q -A -t -c "SELECT available_quantity FROM public.products WHERE id='$PRODUCT'")
# Session B: publish pid (committed), then hold the guest sequence —
# customer row first, product only once A is observed blocked.
cat > "$OUT/real_b.sql" <<SQL
INSERT INTO wof14_barrier VALUES ('t23-b-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.customers WHERE phone_number='$PHONE' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_apid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t23-a-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_apid FROM wof14_barrier WHERE k='t23-a-pid';
  IF v_apid IS NULL THEN
    RAISE EXCEPTION 'T23a: session A never published its pid';
  END IF;
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid=v_apid AND wait_event_type='Lock') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$PRODUCT' FOR UPDATE;
COMMIT;
SQL
# Session A: the REAL process_checkout for the already-linked customer.
# Waits (committed rows + pg_locks system view) until B demonstrably holds
# the customer row lock, then calls the RPC.
cat > "$OUT/real_a.sql" <<SQL
SELECT set_config('request.jwt.claims',
  '{"sub":"$AUTH_USER","phone":"$PHONE","role":"authenticated"}', false);
SELECT set_config('request.jwt.claim.sub', '$AUTH_USER', false);
INSERT INTO wof14_barrier VALUES ('t23-a-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_bpid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t23-b-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_bpid FROM wof14_barrier WHERE k='t23-b-pid';
  IF v_bpid IS NULL THEN
    RAISE EXCEPTION 'T23a: session B never published its pid';
  END IF;
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS ( SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE l.pid = v_bpid AND c.relname = 'customers' AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
SELECT public.process_checkout(
    p_total_amount := 5000, p_farmer_tip := 0,
    p_payment_method := 'COD', p_payment_status := 'COD_PENDING',
    p_idempotency_key := '$IDEM',
    p_items := '[{"product_id":"$PRODUCT","quantity":1,"price_locked":5000,"name":"Tomatoes"}]');
SQL
psql -X -q -A -t -f "$OUT/real_a.sql" > "$OUT/real_a.out" 2>&1 &
A1=$!
psql -X -q -A -t -f "$OUT/real_b.sql" > "$OUT/real_b.out" 2>&1 &
B1=$!
wait "$A1" || true
wait "$B1" || true

REAL_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/real_a.out" "$OUT/real_b.out" | awk -F: '{s+=$2} END{print s+0}')
# Review round 6 (finding 3): a session that died of a barrier timeout (or any
# error) invalidates the proof - the interleave was NOT demonstrated.
SESSION_ERR=$(grep -c 'BARRIER TIMEOUT' "$OUT/real_a.out" "$OUT/real_b.out" | awk -F: '{s+=$2} END{print s+0}')
ORDER_ID=$(psql -X -q -A -t -c "SELECT id FROM public.orders WHERE idempotency_key='$IDEM'")
STOCK_AFTER=$(psql -X -q -A -t -c "SELECT available_quantity FROM public.products WHERE id='$PRODUCT'")
STOCK_DELTA=$(awk -v a="$STOCK_BEFORE" -v b="$STOCK_AFTER" 'BEGIN{printf "%.2f", a-b}')
RPC_OK=$(grep -cE '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' "$OUT/real_a.out")

echo "NOTICE: T23a interleave: deadlocks=$REAL_DL order=${ORDER_ID:-none} rpc_ok=$RPC_OK stock_delta=$STOCK_DELTA"

if [ "$REAL_DL" -eq 0 ] && [ "$SESSION_ERR" -eq 0 ] && [ -n "$ORDER_ID" ] && [ "$RPC_OK" -ge 1 ] && [ "$STOCK_DELTA" = "1.00" ]; then
    echo "VERDICT|T23a|PASS|real authenticated existing-customer checkout completes under the guest customer-first lock sequence without deadlock (stock_delta=$STOCK_DELTA)"
else
    echo "VERDICT|T23a|FAIL|interleave not proven or inversion observed: deadlocks=$REAL_DL session_errors=$SESSION_ERR order=${ORDER_ID:-none} rpc_ok=$RPC_OK stock_delta=$STOCK_DELTA"
    cat "$OUT/real_a.out" "$OUT/real_b.out"
fi

# --------------------------- T23b: product sort-key mechanism proof ---------
psql -X -q -v ON_ERROR_STOP=1 -c "TRUNCATE wof14_barrier;" || true
# Inverted pair: P locks in MIXED-CASE text order (XB first, because
# 'B1...' text-sorts before 'a1...'); Q locks in canonical text order
# (YA first, because 'a1...' sorts before 'b1...'). Same two rows,
# opposite orders -> the cycle T23b exists to expose.
cat > "$OUT/inv_p.sql" <<SQL
INSERT INTO wof14_barrier VALUES ('t23b-p-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.products WHERE id='$XB_UC' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_qpid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t23b-q-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_qpid FROM wof14_barrier WHERE k='t23b-q-pid';
  IF v_qpid IS NULL THEN
    RAISE EXCEPTION 'T23b: session Q never published its pid';
  END IF;
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS ( SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE l.pid = v_qpid AND c.relname = 'products' AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$YA' FOR UPDATE;
COMMIT;
SQL
cat > "$OUT/inv_q.sql" <<SQL
INSERT INTO wof14_barrier VALUES ('t23b-q-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.products WHERE id='$YA' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_ppid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t23b-p-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_ppid FROM wof14_barrier WHERE k='t23b-p-pid';
  IF v_ppid IS NULL THEN
    RAISE EXCEPTION 'T23b: session P never published its pid';
  END IF;
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS ( SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE l.pid = v_ppid AND c.relname = 'products' AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$XB' FOR UPDATE;
COMMIT;
SQL
psql -X -q -f "$OUT/inv_p.sql" > "$OUT/inv_p.out" 2>&1 &
P1=$!
psql -X -q -f "$OUT/inv_q.sql" > "$OUT/inv_q.out" 2>&1 &
Q1=$!
wait "$P1" || true
wait "$Q1" || true
INV_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/inv_p.out" "$OUT/inv_q.out" | awk -F: '{s+=$2} END{print s+0}')

# Shared pair: BOTH sessions take the rows in uuid order (YA first, then
# XB) regardless of payload case — the property the ::UUID sort key gives
# the real checkout loops. They serialise; no deadlock.
psql -X -q -v ON_ERROR_STOP=1 -c "TRUNCATE wof14_barrier;" || true
cat > "$OUT/sh_p.sql" <<SQL
INSERT INTO wof14_barrier VALUES ('t23b-p2-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.products WHERE id='$YA' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_qpid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t23b-q2-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_qpid FROM wof14_barrier WHERE k='t23b-q2-pid';
  IF v_qpid IS NOT NULL THEN
    v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS ( SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE l.pid = v_qpid AND c.relname = 'products' AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
  END IF;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$XB_UC' FOR UPDATE;
COMMIT;
SQL
cat > "$OUT/sh_q.sql" <<SQL
INSERT INTO wof14_barrier VALUES ('t23b-q2-pid', pg_backend_pid()::text)
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
BEGIN;
SELECT 1 FROM public.products WHERE id='$YA' FOR UPDATE;
DO \$\$
DECLARE
  v_ok BOOLEAN;  v_ppid BIGINT;
BEGIN
  v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='t23b-p2-pid') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
  SELECT v::bigint INTO v_ppid FROM wof14_barrier WHERE k='t23b-p2-pid';
  IF v_ppid IS NOT NULL THEN
    v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS ( SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE l.pid = v_ppid AND c.relname = 'products' AND l.mode = 'RowShareLock' AND l.granted) THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
  END IF;
END
\$\$;
SELECT 1 FROM public.products WHERE id='$XB' FOR UPDATE;
COMMIT;
SQL
psql -X -q -f "$OUT/sh_p.sql" > "$OUT/sh_p.out" 2>&1 &
P2=$!
psql -X -q -f "$OUT/sh_q.sql" > "$OUT/sh_q.out" 2>&1 &
Q2=$!
wait "$P2" || true
wait "$Q2" || true
SHARED_DL=$(grep -c 'SQLSTATE 40P01\|deadlock detected' "$OUT/sh_p.out" "$OUT/sh_q.out" | awk -F: '{s+=$2} END{print s+0}')

if [ "$INV_DL" -ge 1 ] && [ "$SHARED_DL" -eq 0 ]; then
    echo "VERDICT|T23b|PASS|text-keyed product ordering deadlocks under mixed-case payloads; the shared uuid-keyed order does not (inv_dl=$INV_DL shared_dl=$SHARED_DL)"
else
    echo "VERDICT|T23b|FAIL|sort-key mechanism unexpected: inv_dl=$INV_DL shared_dl=$SHARED_DL"
    cat "$OUT/inv_p.out" "$OUT/inv_q.out" "$OUT/sh_p.out" "$OUT/sh_q.out"
fi
