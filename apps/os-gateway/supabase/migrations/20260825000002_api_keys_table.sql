-- ============================================================================
-- 20260825000002_api_keys_table.sql
--
-- PURPOSE: Create the `api_keys` table backing the Jayeone developer
--          dashboard's "API Keys" page (the MK-10 broken-contract fix).
--
-- BACKGROUND — MK-10 red-team finding
--   The marketing site (developer dashboard) was updated to call:
--       POST ${OS_GATEWAY_URL}/api/api-keys/generate
--       POST ${OS_GATEWAY_URL}/api/api-keys/revoke
--   but the os-gateway had no such endpoints AND no backing table. Every
--   "Create API Key" click 404'd, leaving the developer dashboard's
--   advertised "secure API key rotation" feature a complete no-op.
--
--   This migration creates the storage layer. The corresponding route
--   handlers live at:
--     - apps/os-gateway/src/app/api/api-keys/generate/route.ts
--     - apps/os-gateway/src/app/api/api-keys/revoke/route.ts
--   Both routes 500 with code 42P01 (undefined_table) until this migration
--   is applied.
--
-- SECURITY PROPERTIES
--   1. UUID PRIMARY KEY (gen_random_uuid):
--        Opaque identifiers returned to the caller as `keyId`. UUIDs are
--        not unguessable, so we DO NOT rely on UUID secrecy alone — see
--        the RLS policy below and the `AND user_id = $user.id` clause in
--        the revoke route. Both layers must pass for any mutation.
--
--   2. user_id REFERENCES auth.users(id) ON DELETE CASCADE:
--        API keys are owned by exactly one user. When the user is deleted
--        (Supabase auth admin API), all their API keys are deleted too —
--        no orphaned credentials survive the user.
--
--   3. key_hash TEXT NOT NULL (bcrypt):
--        The plaintext API key is NEVER stored. We store bcrypt(plaintext)
--        with cost factor 10 (same as auth.users.encrypted_password). At
--        rest, even a DB read by an attacker cannot recover any usable
--        key — bcrypt is one-way.
--
--   4. NAME (default 'Default'):
--        Human label for the key ("Production CI runner", "Staging
--        mobile app"). Capped at 120 chars in the route handler to prevent
--        log-injection / oversized labels.
--
--   5. last_used_at TIMESTAMPTZ (nullable):
--        Updated by the API-key verifier on every authenticated request.
--        Lets the dashboard surface "last used 2 minutes ago" so users
--        can spot keys that are still in use vs. dead.
--
--   6. created_at TIMESTAMPTZ DEFAULT NOW():
--        For audit / aging dashboards ("this key is 90 days old — rotate?").
--
--   7. revoked_at TIMESTAMPTZ (nullable):
--        Set by /api/api-keys/revoke. We do NOT delete the row — the
--        key_hash + revoked_at is retained so the verifier can answer
--        "was this revoked key ever used after revocation?" (which would
--        indicate a stolen key on a server that hasn't picked up the
--        revocation yet).
--
--   8. ROW LEVEL SECURITY:
--        The `owner_manages_api_keys` policy enforces `user_id = auth.uid()`
--        for ALL operations (SELECT, INSERT, UPDATE, DELETE) on the
--        `authenticated` role. This is the database-side IDOR defense:
--        even if a route handler is refactored to forget the
--        `WHERE user_id = $user.id` clause, RLS will still refuse the
--        operation.
--
--        The service_role (used by the route handlers via
--        getSupabaseServerAdmin) BYPASSES RLS — this is intentional, but
--        means the routes MUST include `AND user_id = $user.id` in their
--        own WHERE clauses. The route handlers in this patch do.
--
-- LAW COMPLIANCE (CLAUDE.md):
--   - Idempotent migration (CREATE TABLE IF NOT EXISTS, CREATE INDEX IF
--     NOT EXISTS, CREATE POLICY IF NOT EXISTS — safe to re-run).
--   - RLS enabled + owner-scoped policy (DPDP Act 2023, §11 — access
--     control on personal data).
--   - Cascade delete on auth.users FK (GDPR / DPDP "right to be
--     forgotten" — deleting the user deletes their credentials).
--   - No FLOAT columns (no financial precision here, but consistency).
--
-- VERIFICATION (after applying):
--   -- RLS is on:
--   SELECT relrowsecurity FROM pg_class WHERE relname = 'api_keys'; -- expect true
--
--   -- Policy exists:
--   SELECT polname FROM pg_policy WHERE polrelid = 'api_keys'::regclass;
--   -- expect: owner_manages_api_keys
--
--   -- Authenticated user can only see their own keys (run as a real
--   -- JWT-authenticated user):
--   --   SELECT id, name, created_at, last_used_at, revoked_at
--   --     FROM api_keys;  -- should return ONLY caller's rows
-- ============================================================================
CREATE TABLE IF NOT EXISTS api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    key_hash TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT 'Default',
    last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ
);

-- Index for the dashboard's "list my keys" query (WHERE user_id = $1
-- ORDER BY created_at DESC). Also serves the revoke route's lookup.
CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys(user_id);

-- Index for the API-key verifier: it looks up by key_id (which is the
-- `jayeone_<32hex>` string's UUID mapping). PRIMARY KEY already gives us
-- this for `id`, so no extra index needed. We DO add a partial index for
-- "active keys only" so the verifier can short-circuit revoked keys at
-- the index level (saves a table fetch on the hot path).
CREATE INDEX IF NOT EXISTS idx_api_keys_active
    ON api_keys(user_id, id)
    WHERE revoked_at IS NULL;

-- ----------------------------------------------------------------------------
-- PART 2: Row Level Security — the database-side IDOR defense.
--
-- This policy is the SECOND layer of defense after the route handlers'
-- `WHERE user_id = $user.id` clause. Defense in depth: if either layer
-- is accidentally weakened in a future refactor, the other still holds.
-- ----------------------------------------------------------------------------
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;

-- Drop+recreate to keep the migration idempotent (CREATE POLICY IF NOT
-- EXISTS does not update an existing policy's body, so we explicitly drop
-- first if present).
DROP POLICY IF EXISTS owner_manages_api_keys ON api_keys;

CREATE POLICY owner_manages_api_keys ON api_keys
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- PART 3: Comments — surface the security intent in `\d+ api_keys`.
-- ----------------------------------------------------------------------------
COMMENT ON TABLE api_keys IS
    'Jayeone developer API keys (MK-10). Plaintext is NEVER stored — only '
    'bcrypt(plaintext) in key_hash. Owner-scoped via RLS '
    '(owner_manages_api_keys policy). Revocation is soft (revoked_at set, '
    'row NOT deleted) so audit trail survives.';

COMMENT ON COLUMN api_keys.key_hash IS
    'bcrypt(plaintext_api_key) with cost factor 10. Plaintext is returned '
    'to the caller EXACTLY ONCE at generation time (see '
    '/api/api-keys/generate). Cannot be reverse-computed at rest.';

COMMENT ON COLUMN api_keys.revoked_at IS
    'Soft-delete timestamp set by /api/api-keys/revoke. Row is NOT deleted '
    'so audit trail (and post-revocation-usage detection) survives.';
