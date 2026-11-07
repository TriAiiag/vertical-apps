#!/usr/bin/env bash
# ==============================================================================
# WO-F14 harness — full offline provisioning + deterministic suite run
# (review round 6, GPT finding 4: the suite must be a CI gate, not an archive)
#
# Boots a PRIVATE, THROWAWAY vanilla PostgreSQL 17 cluster, applies the Supabase
# shim + extension stubs, replays the entire forward-only migration chain, and
# runs supabase/tests/wo-f14/run_all.sh — failing CLOSED on any verdict failure,
# missing verdict, or barrier timeout (the barriers themselves raise).
#
# NEVER points at anything shared: the cluster lives in a fresh mktemp dir on a
# private unix socket. DO NOT RUN AGAINST PRODUCTION.
#
# Requirements on PATH: initdb, pg_ctl, createdb, psql from PostgreSQL 17, and
# the postgis + vector extensions available to the cluster (PGDG packages
# postgresql-17-postgis-3 / postgresql-17-pgvector, or a postgres+postgis+vector
# install). The pg_net/pg_cron Supabase-only extensions are stubbed from this
# directory into the cluster's extension dir (needs write access — CI runs as a
# user-owned install; locally pass EXTDIR=... if you keep a portable tree).
# ==============================================================================
set -euo pipefail
cd "$(dirname "$0")"            # supabase/tests/wo-f14/harness

PGVER="${PGVER:-17}"
EXTDIR="${EXTDIR:-$(pg_config --sharedir)/extension}"
WORK="$(mktemp -d /tmp/wof14-harness.XXXXXX)"
SOCK="$WORK/sock"; mkdir -p "$SOCK"
PORT="${PORT:-55432}"
DBNAME="${DBNAME:-wof14_suite}"

cleanup() {
    pg_ctl -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true
    rm -rf "$WORK"
}
trap cleanup EXIT

echo "== [1/6] extension stubs -> $EXTDIR"
for f in pg_net.control pg_net--1.0.sql pg_cron.control pg_cron--1.0.sql; do
    if [ -w "$EXTDIR" ]; then
        cp "$f" "$EXTDIR/"
    elif [ -f "$EXTDIR/$f" ]; then
        echo "  $f already present in $EXTDIR"
    else
        echo "FAIL: cannot install $f into $EXTDIR (not writable and not present); set EXTDIR to a writable extension dir"; exit 1
    fi
done

echo "== [2/6] initdb (throwaway cluster at $WORK)"
initdb -D "$WORK/data" --auth=trust --no-locale -U postgres >/dev/null

echo "== [3/6] start postgres on $SOCK:$PORT"
pg_ctl -D "$WORK/data" -l "$WORK/postgres.log" \
    -o "-k $SOCK -p $PORT -c listen_addresses=''" start >/dev/null
for i in $(seq 1 60); do pg_isready -h "$SOCK" -p "$PORT" >/dev/null 2>&1 && break; sleep 0.5; done
pg_isready -h "$SOCK" -p "$PORT"

echo "== [4/6] create database + shim"
createdb -h "$SOCK" -p "$PORT" -U postgres "$DBNAME"
psql -X -q -h "$SOCK" -p "$PORT" -U postgres -d "$DBNAME" -v ON_ERROR_STOP=1 \
    -f vanilla_pg_shim.sql

echo "== [5/6] replay migration chain"
PGHOST="$SOCK" PGPORT="$PORT" PGUSER=postgres PGDATABASE="$DBNAME" bash replay_chain.sh

echo "== [6/6] deterministic WO-F14 suite"
cd ..
PGHOST="$SOCK" PGPORT="$PORT" PGUSER=postgres PGDATABASE="$DBNAME" bash run_all.sh
