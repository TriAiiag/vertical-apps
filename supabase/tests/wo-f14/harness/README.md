# WO-F14 offline test harness

Deterministic PostgreSQL-17 rig for the WO-F14 money-trust suite — the same
harness that produced the committed `evidence/` logs, now reproducible in CI
and on any machine (review round 6, GPT finding 4).

## What is here

| File | Purpose |
|---|---|
| `vanilla_pg_shim.sql` | The Supabase surface a plain cluster needs: roles `anon`/`authenticated`/`service_role` + the `auth` schema (`uid()`/`jwt()` over the `request.jwt.*` GUCs the suite fixtures drive). Idempotent. |
| `pg_net.control`, `pg_net--1.0.sql` | SQL-only stub for the Supabase-only `pg_net` extension (no HTTP daemon; `net.http_get()` is a recording no-op). |
| `pg_cron.control`, `pg_cron--1.0.sql` | SQL-only stub for `pg_cron` (no scheduler daemon; `cron.schedule()` records rows in `cron.job`). |
| `replay_chain.sh` | Replays the full forward-only migration chain (`supabase/migrations/*.sql`, sorted) into `$PGDATABASE`, failing on the first error. |
| `ci_run.sh` | One command: throwaway `initdb` cluster on a private socket → shim → chain → `run_all.sh`, failing closed on any verdict failure, missing verdict or barrier timeout. |

`postgis` and `vector` must be REAL extensions available to the cluster
(PGDG: `postgresql-17-postgis-3`, `postgresql-17-pgvector`).

## Run locally

```bash
bash supabase/tests/wo-f14/harness/ci_run.sh
```

## Run in CI

`.github/workflows/w1-gate.yml` job **J5 (wo-f14-suite)** installs PGDG
PostgreSQL 17 + PostGIS + pgvector on `ubuntu-latest` and executes
`ci_run.sh`. The stub control files are installed into the cluster's
extension directory by the script itself.

## Against a real Supabase staging project

None of this is needed: point `PGHOST/PGPORT/PGUSER/PGDATABASE` at the
session pooler URI with the `postgres` role and run `run_all.sh` directly
(after the chain has been pushed). See the header of `run_all.sh`.

**Never run the suite against production** — it writes orders, customers,
coupons and stock movements.
