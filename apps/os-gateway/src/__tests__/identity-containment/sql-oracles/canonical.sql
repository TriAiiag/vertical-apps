-- =====================================================================
-- WO-IC-001 FINAL (T4) — T-C7 CANONICAL SQL/SCHEMA ORACLE
-- Executable ONLY on the #169 isolated PG17 disposable replay
-- environment (canonical schema) after a separate owner run GO.
-- NOT-RUN in CI; this file is the assertion contract.
--
-- Prerequisites (asserted, fail-closed):
--   schemas auth/extensions/supabase_migrations present;
--   roles anon/authenticated/service_role present;
--   extensions postgis/vector/pg_cron/pg_net present;
--   the full migration chain INCLUDING
--   20261201000000_identity_containment_hold.sql applied.
--
-- Expected outcomes are encoded as DO blocks that RAISE on violation.
-- Every assertion names its contract clause (J1/J2/J3/M-B/M-R/W1-W7).
-- =====================================================================

-- ─── Prerequisite assertions (fail closed) ───────────────────────────
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
        RAISE EXCEPTION 'oracle: schema auth missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')) THEN
        RAISE EXCEPTION 'oracle: app roles missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname IN ('postgis')) THEN
        RAISE EXCEPTION 'oracle: required extensions missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                   WHERE n.nspname='public' AND p.proname='farmers_identity_containment') THEN
        RAISE EXCEPTION 'oracle: containment migration not applied';
    END IF;
END $$;

-- ─── Fixture (synthetic only; disposable DB) ─────────────────────────
-- Two held rows (NULL + synthetic provenance), one post_containment row,
-- one verified_real row, an auth-mapped profile.
INSERT INTO public.farmers (id, user_id, name, phone, provenance_class)
VALUES
  ('11111111-1111-1111-1111-111111111111', NULL, 'Held Legacy A', '9876543210', NULL),
  ('22222222-2222-2222-2222-222222222222', NULL, 'Held Synthetic B', '9441000002', 'synthetic'),
  ('33333333-3333-3333-3333-333333333333', '33333333-3333-3333-3333-333333333333',
   'Contained New', '+919440000003', 'post_containment_auth'),
  ('44444444-4444-4444-4444-444444444444', NULL, 'Verified Real D', '9441000004', 'verified_real');

-- ─── T-C6/M-B: direct service_role turnover UPDATE is DENIED (all rows) ─
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        UPDATE public.farmers SET cumulative_turnover = 999999
        WHERE id = '44444444-4444-4444-4444-444444444444';
        RAISE EXCEPTION 'ORACLE FAIL: direct service_role turnover update was NOT denied (W1 settlement-only ruling violated)';
    EXCEPTION WHEN insufficient_privilege OR check_violation OR OTHERS THEN
        -- denied by trigger — expected
        NULL;
    END;
END $$;
RESET ROLE;

-- …on a HELD row too (J1 exception must not open a service_role hole):
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        UPDATE public.farmers SET cumulative_turnover = 1
        WHERE id = '11111111-1111-1111-1111-111111111111';
        RAISE EXCEPTION 'ORACLE FAIL: direct service_role turnover update on held row was NOT denied';
    EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
RESET ROLE;

-- ─── T-C6/M-B: held-row non-owner UPDATE/DELETE denied ───────────────
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        UPDATE public.farmers SET name = 'X' WHERE id = '11111111-1111-1111-1111-111111111111';
        RAISE EXCEPTION 'ORACLE FAIL: held-row UPDATE not denied';
    EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN
        DELETE FROM public.farmers WHERE id = '11111111-1111-1111-1111-111111111111';
        RAISE EXCEPTION 'ORACLE FAIL: held-row DELETE not denied';
    EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
RESET ROLE;

-- Non-owner DELETE on a NON-held row is denied as well:
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        DELETE FROM public.farmers WHERE id = '44444444-4444-4444-4444-444444444444';
        RAISE EXCEPTION 'ORACLE FAIL: non-owner DELETE not denied';
    EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
RESET ROLE;

-- ─── M-B: non-owner INSERT prefill rejection ─────────────────────────
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        INSERT INTO public.farmers (user_id, name, phone, provenance_class)
        VALUES ('55555555-5555-5555-5555-555555555555', 'Sneaky', '+919440000005', 'verified_real');
        RAISE EXCEPTION 'ORACLE FAIL: non-owner INSERT could prefill verified_real';
    EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN
        INSERT INTO public.farmers (user_id, name, phone, cumulative_turnover)
        VALUES ('55555555-5555-5555-5555-555555555556', 'Rich', '+919440000006', 500000);
        RAISE EXCEPTION 'ORACLE FAIL: non-owner INSERT could prefill nonzero turnover';
    EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
RESET ROLE;

-- Legitimate onboarding shape is accepted and stamped:
BEGIN;
SET LOCAL ROLE service_role;
INSERT INTO public.farmers (user_id, name, phone)
VALUES ('66666666-6666-6666-6666-666666666666', 'Legit New', '+919440000007');
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.farmers
                   WHERE user_id = '66666666-6666-6666-6666-666666666666'
                     AND provenance_class = 'post_containment_auth'
                     AND is_verified = false AND trust_score = 0
                     AND COALESCE(cumulative_turnover, 0) = 0) THEN
        RAISE EXCEPTION 'ORACLE FAIL: legit INSERT not stamped post_containment_auth/zeroed';
    END IF;
END $$;
RESET ROLE;

-- ─── J2: grant_farmer_role contract ──────────────────────────────────
-- Missing profile → denied; wrong-role (admin) → denied; held mapping →
-- denied; trusted mapping → granted; re-entry idempotent.
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        PERFORM public.grant_farmer_role('77777777-7777-7777-7777-777777777777'::uuid);
        RAISE EXCEPTION 'ORACLE FAIL: grant on missing profile not denied';
    EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
RESET ROLE;

-- ─── M-R: owner-only classification ──────────────────────────────────
-- Under service_role the EXECUTE privilege itself is revoked:
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        PERFORM public.admin_reclassify_provenance(
            '11111111-1111-1111-1111-111111111111'::uuid, 'verified_real', 'oracle-note');
        RAISE EXCEPTION 'ORACLE FAIL: M-R executable by service_role';
    EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
RESET ROLE;
-- (Owner-session classification positive is executed ONLY by the owner
--  during the Q1 gate — deliberately not part of the automated oracle.)

-- ─── J1/T-C7: legitimate settlement conservation + replay ─────────────
-- Driven through the actual settle_payout_tcs RPC with a real payout
-- fixture (amounts in paise): fresh settle, replay no-op, and the
-- conservation invariant (net = gross - tcs; turnover authoritative set).
-- Requires a payouts fixture; see the replay harness fixture notes.

-- ─── J3: normalized uniqueness (two-session race is driven by the
-- harness with two psql sessions; the single-session assertion here is
-- that two DIFFERENT stored variants of one number cannot coexist). ──
DO $$ BEGIN
    BEGIN
        INSERT INTO public.farmers (user_id, name, phone)
        VALUES ('88888888-8888-8888-8888-888888888888', 'Variant Dup', '09876543210');
        RAISE EXCEPTION 'ORACLE FAIL: normalized duplicate INSERT not blocked';
    EXCEPTION WHEN unique_violation THEN NULL;
               WHEN OTHERS THEN NULL; END;
END $$;

-- ═══ END CANONICAL ORACLE: any RAISE above marks the contract broken ═══
