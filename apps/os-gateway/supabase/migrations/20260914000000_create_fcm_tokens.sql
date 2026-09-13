-- M-5 (issue #51): FCM device-token registry — push notification foundation.
--
-- Debate-approved design (Skeptic-approved Round 3 + final GO):
--   * fcm_tokens: one row per physical device token, globally UNIQUE —
--     re-registration on a different account rebinds ownership (device
--     hand-me-downs in the field are real).
--   * RLS owner-only policies as defense in depth; the server path uses the
--     service-role admin client which bypasses RLS, and the /api/notifications
--     register route derives user_id from the VERIFIED session (never from
--     the request body) — the O6/IDOR discipline.
--   * sync_fcm_token RPC: service-role-only (CLAUDE.md privilege-inheritance
--     law: REVOKE from PUBLIC/anon/authenticated, GRANT service_role).
--     Atomic upsert keeps last_seen_at fresh (heartbeat) without a second
--     round-trip.
--   * CLAUDE.md FK-companion law: idx_fcm_tokens_user_id joins without a
--     full scan (the sender looks tokens up by user_id on every notify).
--
-- Two-tree mirror discipline (GAP-6 class): this file is byte-identical in
-- supabase/migrations/ and apps/os-gateway/supabase/migrations/ — the P0-4
-- tripwire in phase0-calibration.test.ts enforces the mirror at CI time.

CREATE TABLE IF NOT EXISTS public.fcm_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'web'
  CHECK (platform IN ('android', 'ios', 'web')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One physical device = one token row, globally unique. ON CONFLICT (token)
-- in sync_fcm_token performs the ownership rebind atomically.
CREATE UNIQUE INDEX IF NOT EXISTS idx_fcm_tokens_token
ON public.fcm_tokens (token);

-- FK companion (CLAUDE.md law): sender path joins on user_id.
CREATE INDEX IF NOT EXISTS idx_fcm_tokens_user_id
ON public.fcm_tokens (user_id);

ALTER TABLE public.fcm_tokens ENABLE ROW LEVEL SECURITY;

-- Owner-only access. Defense in depth: the writing path is service-role
-- (bypasses RLS), but these policies keep any future direct client access
-- honest — a user can only ever see/modify rows bound to their own uid.
CREATE POLICY "fcm_owner_insert" ON public.fcm_tokens
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "fcm_owner_select" ON public.fcm_tokens
FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "fcm_owner_update" ON public.fcm_tokens
FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "fcm_owner_delete" ON public.fcm_tokens
FOR DELETE TO authenticated
USING (auth.uid() = user_id);

-- Secure upsert — callable ONLY by the service role. p_user_id always comes
-- from the verified session server-side; clients never supply identity.
CREATE OR REPLACE FUNCTION public.sync_fcm_token(
  p_user_id UUID,
  p_token TEXT,
  p_platform TEXT DEFAULT 'web'
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'p_user_id is required (verified session user)';
    END IF;

    -- FCM registration tokens are base64url-ish, ~140-180 chars today;
    -- bound generously so format evolution does not break registration.
    IF p_token IS NULL OR length(p_token) < 100 OR length(p_token) > 512 THEN
        RAISE EXCEPTION 'invalid FCM token shape';
    END IF;

    IF p_platform NOT IN ('android', 'ios', 'web') THEN
        RAISE EXCEPTION 'invalid platform: %', p_platform;
    END IF;

    INSERT INTO public.fcm_tokens (user_id, token, platform)
    VALUES (p_user_id, p_token, p_platform)
    ON CONFLICT (token) DO UPDATE
        SET user_id     = EXCLUDED.user_id,
            platform    = EXCLUDED.platform,
            last_seen_at = NOW();
END;
$$;

-- CLAUDE.md privilege-inheritance law: anon/authenticated inherit EXECUTE
-- from PUBLIC unless revoked explicitly.
REVOKE EXECUTE ON FUNCTION public.sync_fcm_token FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_fcm_token TO service_role;
