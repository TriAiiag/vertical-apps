#!/usr/bin/env bash
# ============================================================================
# WO-F14 local vanilla-PostgreSQL harness — clean-DB replay builder.
# NOT needed on Supabase (the platform provides roles, auth, storage, cron,
# net natively). Use this only to replay the whole migration chain on a
# stock PostgreSQL 15+ server offline.
#
# Prerequisites (no root required):
#   1. PostgreSQL server binaries (this run used portable Debian 17.11 debs:
#      postgresql-17, postgresql-client-17, postgresql-17-pgvector,
#      postgresql-17-postgis-3 (+scripts, libgeos-c1t64, libgdal36)
#      extracted with dpkg -x into $PGBASE; postgis.control aliased from
#      postgis-3.control).
#   2. The pg_cron / pg_net SQL-only stubs in ./stubext copied into
#      $PGBASE/usr/share/postgresql/<ver>/extension/ (the chain only calls
#      cron.schedule/unschedule and net.http_get; scheduling semantics are
#      not under test).
#   3. Then:  PGBASE=/path/to/pgtree PGDATA=/path/to/pgdata \
#             bash build_test_db.sh <dbname> [migrations_dir]
#      Applies supabase_shim.sql (roles, auth, storage, platform default
#      privileges) and replays the chain with per-file ON_ERROR_STOP.
# ============================================================================
set -euo pipefail
cd "$(dirname "$0")"

: "${PGBASE:?set PGBASE to the extracted PostgreSQL tree}"
: "${PGDATA:?set PGDATA to the cluster data directory}"
PGBIN="$PGBASE/usr/lib/postgresql/17/bin"
[ -x "$PGBIN/psql" ] || PGBIN="$PGBASE/usr/lib/postgresql/16/bin"
export PATH="$PGBIN:$PATH"

DBNAME="${1:?usage: build_test_db.sh <dbname> [migrations_dir]}"
MIGDIR="${2:-$(cd ../../../ && pwd)/migrations}"   # supabase/tests/wo-f14/local_harness -> supabase/migrations
SOCK=$(dirname "$PGDATA")/sock
mkdir -p "$SOCK"
export PGHOST="$SOCK" PGPORT=55432 PGUSER=postgres PGDATABASE=postgres

if ! pg_ctl -D "$PGDATA" status >/dev/null 2>&1; then
    [ -f "$PGDATA/PG_VERSION" ] || initdb -D "$PGDATA" -U postgres --auth=trust --encoding=UTF8
    pg_ctl -D "$PGDATA" -l "$(dirname "$PGDATA")/postgres.log" \
        -o "-k $SOCK -p $PGPORT -c listen_addresses='127.0.0.1'" start
    for i in $(seq 1 30); do pg_isready -h "$SOCK" -p "$PGPORT" >/dev/null 2>&1 && break; sleep 0.5; done
fi
pg_isready -h "$SOCK" -p "$PGPORT"

psql -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $DBNAME;"
psql -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $DBNAME;"
psql -d "$DBNAME" -v ON_ERROR_STOP=1 -f "$(pwd)/supabase_shim.sql"

n=0
for f in "$MIGDIR"/*.sql; do
    n=$((n+1))
    if psql -d "$DBNAME" -v ON_ERROR_STOP=1 -f "$f"; then
        echo "OK   $n  $(basename "$f")"
    else
        echo "FAIL $n  $(basename "$f")"
        exit 1
    fi
done
echo "replay complete: $n migrations, 0 failures on db=$DBNAME"
