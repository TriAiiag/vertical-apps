-- ==============================================================================
-- WO-F14 offline test harness — vanilla PostgreSQL 17 shim (review round 6)
-- ==============================================================================
-- Makes a PLAIN postgres:17 / PGDG cluster replay the full JayeoneOS migration
-- chain and run the deterministic WO-F14 suite, WITHOUT any Supabase platform:
--
--   * the three Supabase roles the migrations GRANT/REVOKE to
--   * the `auth` schema with uid()/jwt() reading the standard GUCs
--     (request.jwt.claim.sub / request.jwt.claims) — exactly what the suite's
--     set_config(...) fixtures drive
--
-- The pg_net/pg_cron Supabase-only extensions are provided as SQL-only stubs
-- (see pg_net.control / pg_cron.control in this directory — install them into
-- the cluster's extension directory first). postgis and vector must be real
-- (PGDG: postgresql-17-postgis-3, postgresql-17-pgvector).
--
-- Against a real Supabase STAGING project none of this is needed — use the
-- session pooler URI with the postgres role instead (run_all.sh header).
--
-- Idempotent: safe to re-run.
-- ==============================================================================

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role NOLOGIN;
    END IF;
    -- Supabase platform semantics: the service role BYPASSES row-level
    -- security (it is the trusted server-side actor). Without this, every
    -- service-role assertion in the suite reads zero rows on RLS-enabled
    -- tables (orders) while the SECURITY DEFINER RPCs still mutate them.
    ALTER ROLE service_role BYPASSRLS;
END
$$;

CREATE SCHEMA IF NOT EXISTS auth;

-- Minimal auth.users: the chain's foreign keys and the suite's linked-customer
-- fixtures reference it (Supabase provides it platform-side in production).
CREATE TABLE IF NOT EXISTS auth.users (
    id UUID PRIMARY KEY,
    email TEXT,
    phone TEXT,
    raw_app_meta_data JSONB,
    raw_user_meta_data JSONB,
    created_at TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $function$
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$function$;

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb
LANGUAGE sql
STABLE
AS $function$
    SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
                    '{}'::jsonb)
$function$;

COMMENT ON SCHEMA auth IS
'WO-F14 offline harness shim: mirrors the Supabase auth surface the migration chain and suite fixtures rely on (uid()/jwt() over the request.jwt.* GUCs). Not for production use.';

-- Supabase platform-side baseline grants (what `supabase` provides on the
-- real platform, reconstructed from the proven harness database): schema
-- USAGE plus default privileges so every table the chain creates carries the
-- same baseline ACLs it would have on Supabase. The chain's own explicit
-- GRANT/REVOKE statements then narrow these exactly as designed.
CREATE SCHEMA IF NOT EXISTS storage;
GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
GRANT ALL ON auth.users TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    GRANT INSERT, SELECT, UPDATE, DELETE ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    GRANT EXECUTE ON FUNCTIONS TO service_role;
