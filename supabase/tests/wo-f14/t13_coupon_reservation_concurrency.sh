#!/usr/bin/env bash
# WO-F14 T13: two concurrent service-role requests cannot reserve the final
# limited-use coupon. The BEFORE INSERT trigger must serialize on coupons.id.
set -uo pipefail
cd "$(dirname "$0")"
: "${PGDATABASE:?set PGDATABASE}"
COUPON='WOF14RACE'
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

mk_session() {
    local side="$1"
    cat > "$OUT/$side.sql" <<EOF
SET ROLE service_role;
DO \$wof14\$
DECLARE v_coupon uuid; v_reservation uuid;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code = '$COUPON';
    BEGIN
        INSERT INTO public.coupon_reservations(coupon_id,status)
        VALUES (v_coupon,'reserved')
        RETURNING id INTO v_reservation;
        RAISE NOTICE 'COUPON_RESERVATION|$side|CREATED|%',v_reservation;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'COUPON_RESERVATION|$side|REJECTED|% [%]',SQLERRM,SQLSTATE;
    END;
END
\$wof14\$;
RESET ROLE;
EOF
}

overall=PASS
for round in 1 2; do
    psql -X -q -v ON_ERROR_STOP=1 -c "DELETE FROM public.coupon_reservations WHERE coupon_id=(SELECT id FROM public.coupons WHERE code='$COUPON'); UPDATE public.coupons SET current_uses=0,is_active=true,expires_at=NULL WHERE code='$COUPON';"

    mk_session a
    mk_session b
    psql -X -q -f "$OUT/a.sql" > "$OUT/a.out" 2>&1 &
    pid_a=$!
    psql -X -q -f "$OUT/b.sql" > "$OUT/b.out" 2>&1 &
    pid_b=$!
    wait "$pid_a" || true
    wait "$pid_b" || true

    created=$(grep -hc 'COUPON_RESERVATION|.*|CREATED|' "$OUT/a.out" "$OUT/b.out" | awk '{s+=$1} END{print s+0}')
    rejected=$(grep -hc 'COUPON_RESERVATION|.*|REJECTED|' "$OUT/a.out" "$OUT/b.out" | awk '{s+=$1} END{print s+0}')
    active=$(psql -X -q -A -t -c "SELECT count(*) FROM public.coupon_reservations WHERE coupon_id=(SELECT id FROM public.coupons WHERE code='$COUPON') AND status='reserved' AND expires_at>now();")

    if [ "$created" = "1" ] && [ "$rejected" = "1" ] && [ "$active" = "1" ]; then
        echo "NOTICE: coupon race round $round: one reservation committed, one rejected, active=$active"
    else
        echo "NOTICE: coupon race round $round: unexpected created=$created rejected=$rejected active=$active"
        cat "$OUT/a.out" "$OUT/b.out"
        overall=FAIL
    fi
done

if [ "$overall" = "PASS" ]; then
    echo "VERDICT|T13|PASS|concurrent final-use reservations are serialized; no over-reservation"
else
    echo "VERDICT|T13|FAIL|concurrent coupon reservations exceeded the permitted capacity"
fi
