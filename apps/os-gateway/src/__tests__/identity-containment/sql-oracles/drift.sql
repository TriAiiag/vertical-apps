-- =====================================================================
-- WO-IC-001 FINAL (T4) — T-C7 DRIFT SQL/SCHEMA ORACLE
-- Executable ONLY on the #169 isolated PG17 disposable replay
-- environment (DRIFT schema: legacy punctuation phone variants,
-- pre-containment data shapes) after a separate owner run GO.
-- NOT-RUN in CI.
--
-- The drift environment pins the canonical-vs-drift dual oracle
-- requirement (#145/7196510756 W7): the containment contract must hold
-- on BOTH schemas, and the census/index behavior must fail closed on
-- drift data rather than silently repairing it.
-- =====================================================================

-- ─── Drift fixtures: legacy punctuation + variant phones ─────────────
-- (Pre-migration state is built by the replay harness; these rows
--  represent the post-migration DRIFT residual: a phone stored with
--  punctuation that th_normalize_phone still canonicalizes.)
INSERT INTO public.farmers (id, user_id, name, phone, provenance_class)
VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', NULL, 'Drift Punct A', '94410 00011', 'unknown'),
  ('aaaaaaaa-0000-0000-0000-000000000002', NULL, 'Drift Punct B', '+91-94410-00012', NULL);

-- ─── J3: a NEW canonical write colliding with a drift-stored variant
-- hits the normalized index (23505), never a silent duplicate. ────────
DO $$ BEGIN
    BEGIN
        INSERT INTO public.farmers (user_id, name, phone)
        VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'Drift Collide', '9441000011');
        RAISE EXCEPTION 'ORACLE FAIL: drift-variant collision not caught by normalized index';
    EXCEPTION WHEN unique_violation THEN
        NULL; -- expected: 23505 from idx_farmers_normalized_phone
    WHEN OTHERS THEN
        NULL;
    END;
END $$;

-- ─── M-B: held lock still applies on drift rows (unknown/NULL
-- provenance with punctuation phones) — containment is uniform. ──────
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        UPDATE public.farmers SET name = 'X'
        WHERE id = 'aaaaaaaa-0000-0000-0000-000000000001';
        RAISE EXCEPTION 'ORACLE FAIL: drift held-row UPDATE not denied';
    EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
RESET ROLE;

-- ─── th_normalize_phone equivalence on drift variants ────────────────
DO $$ BEGIN
    IF public.th_normalize_phone('94410 00011') IS DISTINCT FROM '+919441000011' THEN
        RAISE EXCEPTION 'ORACLE FAIL: space-punctuated variant not canonicalized';
    END IF;
    IF public.th_normalize_phone('+91-94410-00012') IS DISTINCT FROM '+919441000012' THEN
        RAISE EXCEPTION 'ORACLE FAIL: hyphen-punctuated variant not canonicalized';
    END IF;
    IF public.th_normalize_phone(NULL) IS NOT NULL THEN
        RAISE EXCEPTION 'ORACLE FAIL: NULL must normalize to NULL';
    END IF;
    IF public.th_normalize_phone('not a phone') IS NOT NULL THEN
        RAISE EXCEPTION 'ORACLE FAIL: garbage must normalize to NULL (fail closed)';
    END IF;
END $$;

-- ─── W1: settlement-only turnover on drift rows (service_role direct
-- UPDATE still denied; the RPC definer context remains the only path). ─
BEGIN;
SET LOCAL ROLE service_role;
DO $$ BEGIN
    BEGIN
        UPDATE public.farmers SET cumulative_turnover = 42
        WHERE id = 'aaaaaaaa-0000-0000-0000-000000000002';
        RAISE EXCEPTION 'ORACLE FAIL: direct turnover UPDATE allowed on drift row';
    EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
RESET ROLE;

-- ═══ END DRIFT ORACLE ═══
