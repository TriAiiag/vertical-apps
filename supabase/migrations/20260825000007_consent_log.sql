-- ====================================================================
-- 🔐 SECURITY FIX (P0-L2): Consent Capture & Audit Trail
-- Migration: 20260825000007_consent_log.sql
-- Project: Jayeon OS
-- Author: Phase-6 Compliance Hardening
--
-- Background
-- ----------
-- The onboarding flow (apps/os-gateway/src/app/api/onboard/route.ts)
-- created farmer records without recording explicit consent to the
-- privacy policy, terms of service, or data-processing agreement.
-- Under India's DPDP Act 2023 (§6–§8) and most global privacy regimes,
-- consent MUST be:
--   - explicit (boolean capture at the moment of submission)
--   - versioned (which exact policy text the user agreed to)
--   - timestamped
--   - attributable (user_id + IP + user-agent for forensic audit)
--   - withdrawable (withdrawn_at column, future use)
--
-- This migration creates the consent_log table with RLS so users can
-- read their own consent history and the service_role can write it.
-- ====================================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1. consent_log table
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consent_log (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    consent_type         TEXT NOT NULL,
        -- 'privacy_policy' | 'terms' | 'marketing' | 'data_processing'
    consent_text_version TEXT NOT NULL,
        -- e.g. 'privacy_policy_v1.0', 'terms_v2.1' — pins the EXACT text
        -- the user agreed to so future policy edits don't retroactively
        -- cover old sign-ups.
    consented_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    withdrawn_at         TIMESTAMPTZ,
        -- NULL = currently active. Set when user withdraws consent.
    ip_address           INET,
        -- For forensic audit. Stored as INET so PG validates format.
    user_agent           TEXT,
        -- Browser/UA string at the moment of consent.
    date_of_birth        DATE,
        -- 🔐 P0-L3: Stored alongside the consent record so we have an
        -- auditable trail that the user was 18+ at consent time.
    metadata             JSONB DEFAULT '{}'::jsonb
        -- Extensible (e.g. cluster_id, language, source_channel).
);

CREATE INDEX IF NOT EXISTS idx_consent_log_user
    ON public.consent_log(user_id);

CREATE INDEX IF NOT EXISTS idx_consent_log_user_type
    ON public.consent_log(user_id, consent_type);

CREATE INDEX IF NOT EXISTS idx_consent_log_consented_at
    ON public.consent_log(consented_at DESC);

-- ----------------------------------------------------------------
-- 2. Row Level Security
-- ----------------------------------------------------------------
ALTER TABLE public.consent_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_log FORCE ROW LEVEL SECURITY;

-- Authenticated users can READ only their own consent records.
DROP POLICY IF EXISTS owner_reads_consent ON public.consent_log;
CREATE POLICY owner_reads_consent
    ON public.consent_log
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

-- Service role (os-gateway server admin) can INSERT and manage all
-- rows — the application writes consent records on behalf of the user
-- during onboarding.
DROP POLICY IF EXISTS service_role_all_consent ON public.consent_log;
CREATE POLICY service_role_all_consent
    ON public.consent_log
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- ----------------------------------------------------------------
-- 3. Constraints
-- ----------------------------------------------------------------
-- r241 repair: guard both CHECK adds for re-runs (idempotency).
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.consent_log'::regclass
                     AND conname = 'chk_consent_type_valid') THEN
        ALTER TABLE public.consent_log
            ADD CONSTRAINT chk_consent_type_valid
            CHECK (consent_type IN (
                'privacy_policy',
                'terms',
                'marketing',
                'data_processing'
            ));
    END IF;

    -- withdrawn_at, if set, must be after consented_at.
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.consent_log'::regclass
                     AND conname = 'chk_withdrawn_after_consented') THEN
        ALTER TABLE public.consent_log
            ADD CONSTRAINT chk_withdrawn_after_consented
            CHECK (withdrawn_at IS NULL OR withdrawn_at >= consented_at);
    END IF;
END $$;

COMMENT ON TABLE public.consent_log IS
    '🔐 P0-L2: Immutable audit trail of user consent captures. Required by DPDP 2023 §6–§8 and GDPR Art. 7. Write-once; withdrawals update withdrawn_at rather than delete the row.';

COMMIT;

-- ====================================================================
-- Rollback
-- ====================================================================
-- BEGIN;
--   DROP TABLE IF EXISTS public.consent_log CASCADE;
-- COMMIT;
