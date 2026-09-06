-- ====================================================================
-- 🔐 SECURITY FIX (P0-L3): Age Verification — Add date_of_birth
-- Migration: 20260825000008_farmers_dob.sql
-- Project: Jayeon OS
-- Author: Phase-6 Compliance Hardening
--
-- Background
-- ----------
-- Onboarding accepted farmers without verifying they are 18+. Minors
-- cannot legally consent to data processing or sign binding contracts
-- in India (Indian Majority Act §3) or most jurisdictions.
--
-- This migration adds date_of_birth to farmers AND a CHECK constraint
-- so the DB refuses to store a DOB that would make the farmer under 18.
--
-- The application layer (onboard-with-consent.ts) also enforces this
-- BEFORE insert, returning 403 with a clear message. The DB constraint
-- is defense-in-depth against a compromised API or a direct service-role
-- insert gone wrong.
--
-- DOB is considered PII; it should never be returned by list endpoints
-- and should be masked in logs.
-- ====================================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1. Add date_of_birth column
-- ----------------------------------------------------------------
ALTER TABLE public.farmers
    ADD COLUMN IF NOT EXISTS date_of_birth DATE;

COMMENT ON COLUMN public.farmers.date_of_birth IS
    '🔐 P0-L3: Farmer date of birth (ISO DATE). Used for 18+ verification at onboarding. Treat as PII — never return via list APIs, mask in logs.';

-- ----------------------------------------------------------------
-- 2. Defense-in-depth CHECK: reject anyone under 18 at insert time.
--    age(birthday, now()) returns an interval; we extract years.
--    The constraint permits NULL for legacy rows; new rows from the
--    onboard route MUST supply a non-null DOB (enforced in app layer).
-- ----------------------------------------------------------------
DO $$
BEGIN
    -- Drop the constraint if it exists from a prior partial rollout.
    ALTER TABLE public.farmers
        DROP CONSTRAINT IF EXISTS chk_farmer_min_age_18;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

ALTER TABLE public.farmers
    ADD CONSTRAINT chk_farmer_min_age_18
    CHECK (
        date_of_birth IS NULL
        OR date_of_birth <= (NOW() - INTERVAL '18 years')::date
    );

-- ----------------------------------------------------------------
-- 3. Index for age-bucket analytics (optional, low write overhead)
-- ----------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_farmers_dob
    ON public.farmers(date_of_birth)
    WHERE date_of_birth IS NOT NULL;

COMMIT;

-- ====================================================================
-- Rollback
-- ====================================================================
-- BEGIN;
--   ALTER TABLE public.farmers DROP CONSTRAINT IF EXISTS chk_farmer_min_age_18;
--   DROP INDEX IF EXISTS public.idx_farmers_dob;
--   ALTER TABLE public.farmers DROP COLUMN IF EXISTS date_of_birth;
-- COMMIT;
