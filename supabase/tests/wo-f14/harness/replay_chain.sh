#!/usr/bin/env bash
# WO-F14 harness — replay the FULL forward-only migration chain into the
# target database (root tree; the apps/os-gateway mirror is byte-identical —
# verified by CI's mirror checks). Requires the harness shim to be applied
# first (vanilla_pg_shim.sql) and the pg_net/pg_cron stubs installed in the
# cluster's extension directory when running on vanilla PostgreSQL.
#
# Usage: PGHOST=... PGPORT=... PGUSER=postgres PGDATABASE=wof14 \
#          bash replay_chain.sh
set -euo pipefail
cd "$(dirname "$0")/../../../.."   # repo root (supabase/tests/wo-f14/harness → root)

: "${PGDATABASE:?set PGDATABASE (and PGHOST/PGPORT/PGUSER as needed)}"

MIG_DIR="supabase/migrations"
[ -d "$MIG_DIR" ] || { echo "FAIL: $MIG_DIR not found (run from a full checkout)"; exit 1; }

shopt -s nullglob
MIGS=( "$MIG_DIR"/*.sql )
echo "replaying ${#MIGS[@]} migrations from $MIG_DIR into $PGDATABASE"
for m in "${MIGS[@]}"; do
    psql -X -q -v ON_ERROR_STOP=1 -f "$m" \
        || { echo "FAIL: migration $m failed"; exit 1; }
done
echo "chain replay complete: ${#MIGS[@]}/${#MIGS[@]} migrations applied"
