#!/usr/bin/env bash
# WO-F14 T07: concurrent attempts to buy the FINAL available inventory unit
# cannot oversell. Two parallel authenticated sessions race for the last unit
# of product P3 (2500 paise, stock 1). Under EVERY interleaving exactly one
# session must succeed, the other must fail OUT_OF_STOCK, final stock is 0,
# and exactly one order row exists per round.
#
# Uses the ambient PG* environment (see run_all.sh).
set -uo pipefail
cd "$(dirname "$0")"
: "${PGDATABASE:?set PGDATABASE}"

P3='33333333-3333-3333-3333-333333333333'
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

mk_session() {  # $1 = round, $2 = side
    cat > "$OUT/s_${1}_${2}.sql" <<EOF
SET ROLE authenticated;
DO \$dz\$
BEGIN
    PERFORM set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","phone":"+919000000001","role":"authenticated"}', false);
    PERFORM set_config('request.jwt.claim.sub',
        '11111111-1111-1111-1111-111111111111', false);
END
\$dz\$;
SELECT public.process_checkout(
    p_total_amount := 2500,
    p_farmer_tip := 0,
    p_payment_method := 'COD',
    p_payment_status := 'COD_PENDING',
    p_idempotency_key := 'wof14-t07-r${1}-${2}-' || (SELECT nonce FROM wof14_run),
    p_items := '[{"product_id":"${P3}","quantity":1,"price_locked":2500,"name":"Green Chillies"}]'
) AS order_id;
EOF
}

overall=PASS
for round in 1 2; do
    psql -q -c "UPDATE products SET available_quantity = 1.00, stock_available = true WHERE id = '$P3';"

    for side in a b; do
        mk_session "$round" "$side"
        psql -X -q -A -t -f "$OUT/s_${round}_${side}.sql" > "$OUT/o_${round}_${side}.out" 2>&1 &
    done
    wait

    ok_a=$(grep -cE '^[0-9a-f-]{36}$' "$OUT/o_${round}_a.out" || true)
    oos_a=$(grep -c 'OUT_OF_STOCK' "$OUT/o_${round}_a.out" || true)
    ok_b=$(grep -cE '^[0-9a-f-]{36}$' "$OUT/o_${round}_b.out" || true)
    oos_b=$(grep -c 'OUT_OF_STOCK' "$OUT/o_${round}_b.out" || true)

    qty=$(psql -t -A -c "SELECT available_quantity FROM products WHERE id = '$P3';")
    orders=$(psql -t -A -c "SELECT count(*) FROM orders WHERE idempotency_key IN ('wof14-t07-r${round}-a-'||(SELECT nonce FROM wof14_run),'wof14-t07-r${round}-b-'||(SELECT nonce FROM wof14_run));")

    if [ "$ok_a" = "1" ] && [ "$oos_a" = "0" ] && [ "$ok_b" = "0" ] && [ "$oos_b" = "1" ] && [ "$qty" = "0.00" ] && [ "$orders" = "1" ]; then
        echo "NOTICE: round $round: a won, b OUT_OF_STOCK, stock=$qty, orders=$orders"
    elif [ "$ok_a" = "0" ] && [ "$oos_a" = "1" ] && [ "$ok_b" = "1" ] && [ "$oos_b" = "0" ] && [ "$qty" = "0.00" ] && [ "$orders" = "1" ]; then
        echo "NOTICE: round $round: b won, a OUT_OF_STOCK, stock=$qty, orders=$orders"
    else
        echo "NOTICE: round $round: UNEXPECTED ok_a=$ok_a oos_a=$oos_a ok_b=$ok_b oos_b=$oos_b qty=$qty orders=$orders"
        overall=FAIL
    fi
done

if [ "$overall" = "PASS" ]; then
    echo "VERDICT|T07|PASS|no oversell under concurrency: each round exactly one winner, one OUT_OF_STOCK, final stock 0"
else
    echo "VERDICT|T07|FAIL|oversell or unexpected concurrency outcome"
fi
