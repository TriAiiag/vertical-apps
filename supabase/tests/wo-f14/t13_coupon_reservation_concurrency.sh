#!/usr/bin/env bash
# WO-F14 T13: two concurrent service-role requests cannot reserve the final
# limited-use coupon. The BEFORE INSERT trigger must serialize on coupons.id.
#
# DETERMINISTIC (chair review round 3): the sessions and the harness
# coordinate so the two reservation transactions provably overlap:
#   * each session registers its backend pid (autocommit, instantly visible);
#   * each session attempts its reservation; the one that WINS the coupon row
#     lock keeps its transaction OPEN (polling a 'release' barrier row) until
#     the harness signals, so the LOSER's INSERT is guaranteed to block
#     inside the capacity trigger on the winner's open transaction;
#   * the harness (running as the cluster owner, which CAN see every backend
#     in pg_stat_activity — role membership hides other roles' rows from
#     service_role) observes the loser with wait_event_type='Lock', records
#     the overlap, and only then writes 'release';
#   * the winner commits, the loser proceeds, re-evaluates capacity against
#     the now-committed reservation and is REJECTED.
# Either session may win the race; the verdict is symmetric and the overlap
# is observed from outside by the harness, not by the racy sessions.
set -uo pipefail
cd "$(dirname "$0")"
: "${PGDATABASE:?set PGDATABASE}"
COUPON='WOF14RACE'
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

psql -X -q -v ON_ERROR_STOP=1 <<SQL
CREATE TABLE IF NOT EXISTS wof14_barrier (k TEXT PRIMARY KEY, v TEXT, at TIMESTAMPTZ DEFAULT NOW());
TRUNCATE wof14_barrier;
SQL

mk_session() {
    local side="$1"
    cat > "$OUT/$side.sql" <<EOF
INSERT INTO wof14_barrier VALUES ('$side-pid', pg_backend_pid()::text);
SET ROLE service_role;
DO \$wof14\$
DECLARE v_coupon UUID; v_reservation UUID; v_ok BOOLEAN;
BEGIN
    SELECT id INTO v_coupon FROM public.coupons WHERE code = '$COUPON';
    BEGIN
        INSERT INTO public.coupon_reservations(coupon_id,status)
        VALUES (v_coupon,'reserved') RETURNING id INTO v_reservation;
        RAISE NOTICE 'COUPON_RESERVATION|$side|CREATED|%', v_reservation;
        -- Hold this transaction open (and with it the coupon row lock taken
        -- by the capacity trigger) until the harness signals 'release'.
        v_ok := FALSE;
  FOR i IN 1..1200 LOOP
    IF EXISTS (SELECT 1 FROM wof14_barrier WHERE k='release') THEN v_ok := TRUE; EXIT; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BARRIER TIMEOUT: expected wait state was never observed within 1200 polls (60s) - the interleave was NOT proven; failing closed (WO-F14 review round 6, finding 3)';
  END IF;
    EXCEPTION WHEN OTHERS THEN
        -- Review round 6 (finding 3): a barrier timeout must NOT be
        -- swallowed into a REJECTED notice - re-raise so the run fails.
        IF SQLERRM LIKE 'BARRIER TIMEOUT%' THEN RAISE; END IF;
        RAISE NOTICE 'COUPON_RESERVATION|$side|REJECTED|% [%]', SQLERRM, SQLSTATE;
    END;
END
\$wof14\$;
RESET ROLE;
INSERT INTO wof14_barrier VALUES ('$side-done','1');
EOF
}

overall=PASS
for round in 1 2; do
    psql -X -q -v ON_ERROR_STOP=1 -c "DELETE FROM public.coupon_reservations WHERE coupon_id=(SELECT id FROM public.coupons WHERE code='$COUPON'); UPDATE public.coupons SET current_uses=0,is_active=true,expires_at=NULL WHERE code='$COUPON'; TRUNCATE wof14_barrier;"

    mk_session a
    mk_session b
    psql -X -q -f "$OUT/a.sql" > "$OUT/a.out" 2>&1 &
    pid_a=$!
    psql -X -q -f "$OUT/b.sql" > "$OUT/b.out" 2>&1 &
    pid_b=$!

    # Wait for both pids, then watch (as the cluster owner) until one of the
    # two sessions is provably BLOCKED on the other's open transaction.
    overlap=0
    for i in $(seq 1 400); do
        blocked=$(psql -X -q -A -t -c "
            SELECT count(*) FROM pg_stat_activity s
             WHERE s.wait_event_type = 'Lock'
               AND s.pid IN (SELECT v::bigint FROM wof14_barrier
                              WHERE k IN ('a-pid','b-pid'));" 2>/dev/null || echo 0)
        if [ "${blocked:-0}" -ge 1 ]; then
            overlap=1
            break
        fi
        # Do not spin forever if a session died before registering.
        kill -0 "$pid_a" 2>/dev/null || kill -0 "$pid_b" 2>/dev/null || break
        sleep 0.05
    done
    # Release the winner: its commit lets the blocked loser evaluate capacity.
    psql -X -q -c "INSERT INTO wof14_barrier VALUES ('release','1');" >/dev/null 2>&1 || true

    wait "$pid_a" || true
    wait "$pid_b" || true

    created=$(grep -hc 'COUPON_RESERVATION|.*|CREATED|' "$OUT/a.out" "$OUT/b.out" | awk '{s+=$1} END{print s+0}')
    rejected=$(grep -hc 'COUPON_RESERVATION|.*|REJECTED|' "$OUT/a.out" "$OUT/b.out" | awk '{s+=$1} END{print s+0}')
    active=$(psql -X -q -A -t -c "SELECT count(*) FROM public.coupon_reservations WHERE coupon_id=(SELECT id FROM public.coupons WHERE code='$COUPON') AND status='reserved' AND expires_at>now();")

    if [ "$created" = "1" ] && [ "$rejected" = "1" ] && [ "$active" = "1" ] && [ "$overlap" = "1" ]; then
        echo "NOTICE: coupon race round $round: one reservation committed, one rejected (overlap observed: a session was blocked on the open winner transaction), active=$active"
    else
        echo "NOTICE: coupon race round $round: unexpected created=$created rejected=$rejected active=$active overlap=$overlap"
        cat "$OUT/a.out" "$OUT/b.out"
        overall=FAIL
    fi
done

if [ "$overall" = "PASS" ]; then
    echo "VERDICT|T13|PASS|coordinated concurrent final-use reservations provably overlap and are serialized; no over-reservation"
else
    echo "VERDICT|T13|FAIL|concurrent coupon reservations exceeded the permitted capacity or the overlap could not be established"
fi
