# Database Engineering & Migration Protocol (Non-Negotiable)

Whenever generating, modifying, or auditing PostgreSQL / Supabase SQL code:

1. GROUND TRUTH OVER SPECULATION
   - Never assume database schema or missing tables from partial file reads.
   - Ground all recommendations on live catalog exports or compiler/linter error outputs.

2. DYNAMIC INTROSPECTION REQUIREMENT
   - For all FUNCTION modifications: Always use dynamic `DO $$` blocks iterating `pg_proc` 
     with `pg_get_function_identity_arguments(p.oid)`. Never hardcode static function signatures 
     to prevent Postgres Error 42725 (overload ambiguity).
   - For all TABLE/POLICY modifications: Wrap in `IF EXISTS` and query `information_schema.tables`.

3. POSTGRESQL PRIVILEGE INHERITANCE LAW
   - Remember that `anon` and `authenticated` inherit EXECUTE permissions from `PUBLIC`.
   - When revoking function access, always execute:
     `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;`

4. FINANCIAL INTEGRITY
   - Never use `FLOAT` or `REAL` for financial balances, ledger entries, or amounts.
   - Always use `INTEGER` (in paise) or `NUMERIC(19,4)`.

5. PERFORMANCE & CONCURRENCY
   - Every Foreign Key must have an accompanying index (`CREATE INDEX idx_<table>_<fk>`).
   - Use `CREATE INDEX CONCURRENTLY` in live environments where supported.
   - For large tables, add constraints with `NOT VALID` followed by `VALIDATE CONSTRAINT`.

6. SECURITY INVOKER ON VIEWS
   - All public schema views must be created/altered with `SET (security_invoker = true)`.

7. FORWARD-ONLY MIGRATIONS
   - Always write idempotent, forward-fixing migrations. Never write data-destroying rollbacks.
