-- ============================================================================
-- WO-F14 TEST HARNESS — Supabase platform shim (NOT part of the repository)
-- ----------------------------------------------------------------------------
-- Purpose: reproduce, on a vanilla PostgreSQL 17 server, the platform-provided
-- objects that the JayeoneOS migration chain assumes exist on Supabase:
--   * roles: anon, authenticated, service_role
--   * schema auth: users table + uid()/jwt() reading the request.jwt.* GUCs
--     (this is how PostgREST propagates the verified JWT into the session)
--   * schema storage: objects table + foldername() (RLS policies reference it)
-- This file is test-harness scaffolding only. It is never committed to the
-- repository and never applied to any Supabase/production database.
--
-- Semantics replicated from Supabase:
--   - service_role BYPASSRLS (Supabase grants this to service_role)
--   - auth.uid() reads request.jwt.claim.sub (set by PostgREST after JWT
--     verification); auth.jwt() reads the full request.jwt.claims JSON
-- ============================================================================
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role NOLOGIN BYPASSRLS;
    END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Supabase platform default privileges (approximation): the platform grants
-- table privileges to the API roles in schema public; RLS and the chain's
-- explicit REVOKEs are the actual access control. Replicated so the harness
-- matches the environment the migrations were authored for.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

-- ---- auth schema ------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS auth.users (
    id                  UUID PRIMARY KEY,
    email               TEXT,
    phone               TEXT,
    raw_app_meta_data   JSONB NOT NULL DEFAULT '{}',
    raw_user_meta_data  JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON auth.users TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID
LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
                    '{}'::jsonb)
$$;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;

-- ---- storage schema ----------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS storage;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS storage.objects (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bucket_id   TEXT,
    name        TEXT,
    owner       UUID,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Supabase semantics: foldername('a/b/c.txt') -> ARRAY['a','b']
CREATE OR REPLACE FUNCTION storage.foldername(p_path TEXT)
RETURNS TEXT[]
LANGUAGE sql STABLE AS $$
    SELECT (string_to_array(p_path, '/'))[1:GREATEST(array_length(string_to_array(p_path, '/'), 1) - 1, 0)]
$$;
GRANT EXECUTE ON FUNCTION storage.foldername(TEXT) TO anon, authenticated, service_role;
