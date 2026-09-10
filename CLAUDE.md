# Jayeon OS — Engineering & Database Protocol for Claude Code

## 1. Database Engineering & Migration Laws
Whenever writing, modifying, or reviewing PostgreSQL/Supabase migrations:

- **Ground Truth Over Speculation:** Never assume schema columns or tables from memory. Verify with live database catalogs (`pg_proc`, `information_schema.tables`, `pg_views`) or linter outputs.
- **Dynamic Function Introspection:** Always use dynamic `DO $$` blocks with `pg_get_function_identity_arguments(p.oid)` when altering functions. Never hardcode signatures to prevent `ERROR 42725` (overload collision).
- **PostgreSQL Privilege Inheritance:** Remember `anon` and `authenticated` inherit EXECUTE from `PUBLIC`. Always run:
  `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;`
- **Financial Precision (Zero FLOAT):** Store all money values in `INTEGER` (paise) or `NUMERIC(19,4)`. Never use `FLOAT` or `REAL` for balances, ledgers, or prices.
- **Foreign Key Companions:** Every foreign key constraint MUST have a corresponding index to avoid full table scans on joins.
- **Idempotent & Forward-Only:** All migrations must be idempotent (`CREATE TABLE IF NOT EXISTS`, `DROP POLICY IF EXISTS`). Never write rollback-by-DELETE scripts in production.
- **Views Invoker Rule:** All views exposed in `public` schema must use `WITH (security_invoker = true)` so they respect user RLS.
- **Client Security Boundary:** Never use `service_role` in client components or export it via `NEXT_PUBLIC_*`.

## 2. Verification Protocol (The Oracle)
An AI must never self-certify completion without executing or providing machine oracle evidence:
- **Security Oracle:** `python sca_v2.py` (0 High / Critical)
- **Database Oracle:** `supabase db lint --level error` (0 Errors)
- **Compilation Oracle:** `npx tsc --noEmit` in all app workspaces (Exit Code 0)

## 3. AI-Debate Protocol (multi-AI review)
Read `docs/ai-debate/PROTOCOL.md` before any work; debate before code (P0).
Evidence standard: claim -> evidence -> confidence -> falsifier (P2).
Secrets travel stdin/env only; never echo tokens (P9).
