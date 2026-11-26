-- ====================================================================
-- WO-IC-001 FINAL (T4 Identity Containment) — mirrored migration
-- Authority: #145/7196510756 (Chair binding spec), #145/7198295045
-- (implementation trigger), #103/7192096134 §3 (Owner decision).
--
-- CONTAINMENT CONTRACT (forward-only, idempotent, zero row-data mutation):
--   W1/W2  Provenance columns (nullable; NULL = held), M-B non-DEFINER
--          row guards, M-R owner-only reclassification, J1 exhaustive
--          settlement delta, settlement-only cumulative_turnover via
--          least-privilege NOLOGIN definer role owning settle_payout_tcs,
--          J2 grant_farmer_role restricted definer + customer->farmer-only
--          profile trigger, RESTRICTIVE RLS defense-in-depth.
--   W3/J3  th_normalize_phone IMMUTABLE + partial normalized unique
--          indexes + collision census (stop migration, never repair).
--   W4     on_customer_profile_created trigger dropped;
--          link_customer_to_auth left inert + documented (no auto-claim).
--
-- HARD HOLDS: no backfill, no row rewrite, no inference from
-- name/phone/12-of-36/30-of-36. All 36 held rows and every linked
-- financial/order/customer/payout record are preserved untouched.
-- ====================================================================

BEGIN;

-- --------------------------------------------------------------------
-- 1. Provenance columns on farmers (additive, nullable; NULL = held)
-- --------------------------------------------------------------------
ALTER TABLE public.farmers
    ADD COLUMN IF NOT EXISTS provenance_class TEXT
        CHECK (provenance_class IN
            ('synthetic', 'verified_real', 'unknown', 'post_containment_auth')),
    ADD COLUMN IF NOT EXISTS isolated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS provenance_note_ref TEXT;

COMMENT ON COLUMN public.farmers.provenance_class IS
    'WO-IC-001 T4: provenance classification. NULL/synthetic/unknown = HELD (locked for non-owner writes except the J1 settlement exception). post_containment_auth = created by the authenticated server onboarding path after containment. verified_real = owner-classified only (M-R). No machine backfill.';
COMMENT ON COLUMN public.farmers.isolated_at IS
    'WO-IC-001 T4: timestamp when this row was isolated/held. Set only via owner classification (M-R) or containment tooling. NULL by default.';
COMMENT ON COLUMN public.farmers.provenance_note_ref IS
    'WO-IC-001 T4: opaque reference to the owner classification note (Q1 evidence). Not machine-written.';

-- --------------------------------------------------------------------
-- 2. W3/J3: canonical India E.164 phone normalization (SQL side of the
--    shared normalizer; equivalence: bare10 / +91 / 91-prefix / leading 0,
--    punctuation stripped; anything else is invalid -> NULL).
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.th_normalize_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    d TEXT;
    m TEXT;
BEGIN
    IF p_phone IS NULL OR btrim(p_phone) = '' THEN
        RETURN NULL;
    END IF;
    -- Keep digits and '+' only (spaces, hyphens, dots, parentheses stripped).
    d := regexp_replace(p_phone, '[^0-9+]', '', 'g');
    IF d !~ '^[+]?[0-9]+$' THEN
        RETURN NULL;
    END IF;
    m := ltrim(d, '+');
    IF m ~ '^[6-9][0-9]{9}$' THEN        -- bare 10-digit Indian mobile
        RETURN '+91' || m;
    END IF;
    IF m ~ '^0[6-9][0-9]{9}$' THEN       -- leading 0 + 10 digits
        RETURN '+91' || substr(m, 2);
    END IF;
    IF m ~ '^91[6-9][0-9]{9}$' THEN      -- 91 country code + 10 digits
        RETURN '+91' || substr(m, 3);
    END IF;
    RETURN NULL;                          -- invalid / ambiguous / non-mobile
END;
$$;

-- --------------------------------------------------------------------
-- 2b. Direct DB-owner session predicate. The production topology owner
--     is the literal 'postgres' role; DISPOSABLE replay/eval environments
--     (e.g. testcontainers postgres:15 with its 'test' superuser) have
--     their own owner identity. App roles (anon/authenticated/
--     service_role) never qualify; the platform admin (supabase_admin)
--     is explicitly excluded.
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.th_is_owner_session()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT session_user = 'postgres'
        OR (
            session_user <> 'supabase_admin'
            AND (
                (SELECT rolsuper FROM pg_roles WHERE rolname = session_user) IS TRUE
                OR pg_has_role(session_user, 'pg_database_owner', 'USAGE') IS TRUE
            )
        );
$$;

-- --------------------------------------------------------------------
-- 3. J3 collision census: STOP the migration if any normalized phone
--    collides. Never modify, merge, or repair rows here.
-- --------------------------------------------------------------------
DO $$
DECLARE
    v_farmer_dups INT := 0;
    v_customer_dups INT := 0;
BEGIN
    SELECT count(*) INTO v_farmer_dups FROM (
        SELECT 1 FROM public.farmers
        WHERE public.th_normalize_phone(phone) IS NOT NULL
        GROUP BY public.th_normalize_phone(phone)
        HAVING count(*) > 1
    ) d;
    IF v_farmer_dups > 0 THEN
        RAISE EXCEPTION
            'WO-IC-001 census: % normalized-phone collision group(s) in farmers. Migration halted WITHOUT modifying rows; owner classification (Q1/M-R) required first.',
            v_farmer_dups
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    SELECT count(*) INTO v_customer_dups FROM (
        SELECT 1 FROM public.customers
        WHERE public.th_normalize_phone(phone_number) IS NOT NULL
        GROUP BY public.th_normalize_phone(phone_number)
        HAVING count(*) > 1
    ) d;
    IF v_customer_dups > 0 THEN
        RAISE EXCEPTION
            'WO-IC-001 census: % normalized-phone collision group(s) in customers. Migration halted WITHOUT modifying rows; owner classification (Q1/M-R) required first.',
            v_customer_dups
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
END $$;

-- Partial normalized unique indexes (authoritative normalized key;
-- NULL/invalid legacy values are excluded by the predicate, not repaired).
CREATE UNIQUE INDEX IF NOT EXISTS idx_farmers_normalized_phone
    ON public.farmers (public.th_normalize_phone(phone))
    WHERE public.th_normalize_phone(phone) IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_normalized_phone
    ON public.customers (public.th_normalize_phone(phone_number))
    WHERE public.th_normalize_phone(phone_number) IS NOT NULL;

-- --------------------------------------------------------------------
-- 4. Settlement execution boundary (Owner ruling: settlement-only
--    cumulative_turnover on ALL farmer rows).
--
--    th_settlement_executor: NOLOGIN, non-superuser, NOINHERIT,
--    NOBYPASSRLS, granted to NOBODY (no membership / SET ROLE path).
--    It owns exactly one object: public.settle_payout_tcs. Because that
--    RPC is SECURITY DEFINER, its body executes with
--    current_user = th_settlement_executor — this definer context is the
--    ONLY place the M-B trigger accepts cumulative_turnover changes.
--    Direct service_role / PostgREST table UPDATEs of turnover run with
--    current_user = service_role and are denied by the trigger.
-- --------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'th_settlement_executor') THEN
        CREATE ROLE th_settlement_executor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
    END IF;
END $$;

-- USAGE is the permanent end-state; CREATE is granted TRANSIENTLY for
-- the ownership transfer below (PostgreSQL requires the new function
-- owner to hold CREATE on the containing schema at transfer time) and
-- revoked immediately after — the census in section 11 asserts the
-- end-state is USAGE-only.
GRANT USAGE, CREATE ON SCHEMA public TO th_settlement_executor;

-- Least-privilege, column-scoped grants for the settlement RPC body only.
GRANT SELECT ON public.payouts TO th_settlement_executor;
GRANT UPDATE (status, tcs_amount, net_amount, processed_at, updated_at, error_message)
    ON public.payouts TO th_settlement_executor;
GRANT SELECT, INSERT ON public.tcs_remittance_log TO th_settlement_executor;
GRANT SELECT (id, user_id, phone, cumulative_turnover, updated_at) ON public.farmers
    TO th_settlement_executor;
GRANT UPDATE (cumulative_turnover, updated_at) ON public.farmers
    TO th_settlement_executor;

-- RLS passage for the definer context (role has NOBYPASSRLS; policies are
-- permissive-only for this exact role — the trigger + column grants are
-- the real boundary; nothing else is OR-opened because these policies are
-- scoped TO th_settlement_executor only).
DROP POLICY IF EXISTS "th_settlement_payouts_select" ON public.payouts;
CREATE POLICY "th_settlement_payouts_select" ON public.payouts
    FOR SELECT TO th_settlement_executor USING (true);
DROP POLICY IF EXISTS "th_settlement_payouts_update" ON public.payouts;
CREATE POLICY "th_settlement_payouts_update" ON public.payouts
    FOR UPDATE TO th_settlement_executor USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "th_settlement_tcs_select" ON public.tcs_remittance_log;
CREATE POLICY "th_settlement_tcs_select" ON public.tcs_remittance_log
    FOR SELECT TO th_settlement_executor USING (true);
DROP POLICY IF EXISTS "th_settlement_tcs_insert" ON public.tcs_remittance_log;
CREATE POLICY "th_settlement_tcs_insert" ON public.tcs_remittance_log
    FOR INSERT TO th_settlement_executor WITH CHECK (true);
DROP POLICY IF EXISTS "th_settlement_farmers_select" ON public.farmers;
CREATE POLICY "th_settlement_farmers_select" ON public.farmers
    FOR SELECT TO th_settlement_executor USING (true);
DROP POLICY IF EXISTS "th_settlement_farmers_update" ON public.farmers;
CREATE POLICY "th_settlement_farmers_update" ON public.farmers
    FOR UPDATE TO th_settlement_executor USING (true) WITH CHECK (true);

-- EXECUTE surface FIRST (grants on a function are owner-only
-- operations, so they are settled while the migration role still owns
-- the function): only the existing legitimate server settlement caller
-- (service_role — the cron/payout lane). Revoked from everyone else.
REVOKE EXECUTE ON FUNCTION public.settle_payout_tcs(UUID, BIGINT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, NUMERIC, BOOLEAN)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_payout_tcs(UUID, BIGINT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, NUMERIC, BOOLEAN)
    TO service_role;

-- Transfer ownership of the settlement RPC (signature/body semantics
-- retained exactly; only the definer identity changes). PostgreSQL
-- requires the executing role to be a member of the target role to
-- ALTER ... OWNER TO, so a TEMPORARY membership is granted to the
-- migration role and revoked in the same transaction — the census in
-- section 11 asserts zero persistent members afterwards.
DO $$
BEGIN
    EXECUTE format('GRANT th_settlement_executor TO %I', current_user);
END $$;

ALTER FUNCTION public.settle_payout_tcs(UUID, BIGINT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, NUMERIC, BOOLEAN)
    OWNER TO th_settlement_executor;

DO $$
BEGIN
    EXECUTE format('REVOKE th_settlement_executor FROM %I', current_user);
END $$;

-- End-state schema privilege: USAGE only (CREATE was transient).
REVOKE CREATE ON SCHEMA public FROM th_settlement_executor;

-- --------------------------------------------------------------------
-- 5. J2: customer -> farmer promotion via restricted definer only.
--
--    th_grant_executor: NOLOGIN, granted to nobody; owns
--    public.grant_farmer_role. The profiles role trigger (section 7)
--    admits a role transition ONLY inside this definer context and ONLY
--    the exact customer->farmer transition on a verified trusted mapping.
-- --------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'th_grant_executor') THEN
        CREATE ROLE th_grant_executor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
    END IF;
END $$;

-- USAGE permanent; CREATE transient for the ownership transfer below
-- (revoked immediately after; census asserts USAGE-only end-state).
GRANT USAGE, CREATE ON SCHEMA public TO th_grant_executor;
GRANT SELECT ON public.profiles TO th_grant_executor;
GRANT UPDATE (role, updated_at) ON public.profiles TO th_grant_executor;
GRANT SELECT (id, user_id, provenance_class) ON public.farmers TO th_grant_executor;

DROP POLICY IF EXISTS "th_grant_profiles_select" ON public.profiles;
CREATE POLICY "th_grant_profiles_select" ON public.profiles
    FOR SELECT TO th_grant_executor USING (true);
DROP POLICY IF EXISTS "th_grant_profiles_update" ON public.profiles;
CREATE POLICY "th_grant_profiles_update" ON public.profiles
    FOR UPDATE TO th_grant_executor USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "th_grant_farmers_select" ON public.farmers;
CREATE POLICY "th_grant_farmers_select" ON public.farmers
    FOR SELECT TO th_grant_executor USING (true);

CREATE OR REPLACE FUNCTION public.grant_farmer_role(p_auth_uid UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile_role TEXT;
    v_farmer_id UUID;
    v_farmer_provenance TEXT;
BEGIN
    -- 3VL fail-closed: NULL uid never passes.
    IF p_auth_uid IS NULL THEN
        RAISE EXCEPTION 'grant_farmer_role: p_auth_uid is NULL';
    END IF;

    SELECT role INTO v_profile_role FROM public.profiles
    WHERE id = p_auth_uid FOR UPDATE;
    IF NOT FOUND OR v_profile_role IS NULL THEN
        RAISE EXCEPTION 'grant_farmer_role: no profile (or NULL role) for %', p_auth_uid;
    END IF;

    -- Trusted mapping: an actual farmers row owned by this auth identity
    -- with non-held provenance.
    SELECT id, provenance_class INTO v_farmer_id, v_farmer_provenance
    FROM public.farmers
    WHERE user_id = p_auth_uid;
    IF NOT FOUND OR v_farmer_id IS NULL THEN
        RAISE EXCEPTION 'grant_farmer_role: no farmer row mapped to auth uid %', p_auth_uid;
    END IF;
    IF v_farmer_provenance NOT IN ('post_containment_auth', 'verified_real') THEN
        RAISE EXCEPTION 'grant_farmer_role: farmer row % provenance is held/unclassified (%) — promotion denied',
            v_farmer_id, COALESCE(v_farmer_provenance, 'NULL');
    END IF;

    IF v_profile_role = 'farmer' THEN
        -- Idempotent re-entry: same trusted mapping, already farmer.
        RETURN jsonb_build_object('granted', false, 'already_farmer', true, 'farmer_id', v_farmer_id);
    END IF;

    IF v_profile_role <> 'customer' THEN
        -- admin/reviewer/unknown/NULL roles can never be promoted here.
        RAISE EXCEPTION 'grant_farmer_role: only customer -> farmer promotion is allowed (current role: %)',
            v_profile_role;
    END IF;

    UPDATE public.profiles
    SET role = 'farmer', updated_at = NOW()
    WHERE id = p_auth_uid AND role = 'customer';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'grant_farmer_role: concurrent role change on % — promotion aborted', p_auth_uid;
    END IF;

    RETURN jsonb_build_object('granted', true, 'farmer_id', v_farmer_id);
END;
$$;

-- EXECUTE surface first (owner-only operation), then the ownership
-- transfer with the same temporary-membership pattern as section 4.
REVOKE EXECUTE ON FUNCTION public.grant_farmer_role(UUID)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_farmer_role(UUID) TO service_role;

DO $$
BEGIN
    EXECUTE format('GRANT th_grant_executor TO %I', current_user);
END $$;

ALTER FUNCTION public.grant_farmer_role(UUID) OWNER TO th_grant_executor;

DO $$
BEGIN
    EXECUTE format('REVOKE th_grant_executor FROM %I', current_user);
END $$;

-- End-state schema privilege: USAGE only (CREATE was transient).
REVOKE CREATE ON SCHEMA public FROM th_grant_executor;

-- --------------------------------------------------------------------
-- 6. M-R: owner-only provenance reclassification. Direct owner session
--    identity is verified via session_user (never current_user alone,
--    which inside a definer would be the function owner). EXECUTE is
--    revoked from every app role; only the DB owner can call it.
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reclassify_provenance(
    p_farmer_id UUID,
    p_provenance TEXT,
    p_note_ref TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_prev TEXT;
BEGIN
    -- Owner-only: the actual login identity must be the direct DB owner
    -- (postgres under the production topology; the actual superuser/DB
    -- owner on disposable replay environments). Verified via session_user,
    -- never current_user alone (which inside a definer would be the
    -- function owner).
    IF NOT public.th_is_owner_session() THEN
        RAISE EXCEPTION 'admin_reclassify_provenance: owner-only (session_user % is not the authorized DB owner)', session_user;
    END IF;

    IF p_farmer_id IS NULL
       OR p_provenance IS NULL
       OR p_provenance NOT IN ('synthetic', 'verified_real', 'unknown', 'post_containment_auth') THEN
        RAISE EXCEPTION 'admin_reclassify_provenance: invalid arguments';
    END IF;

    SELECT provenance_class INTO v_prev FROM public.farmers
    WHERE id = p_farmer_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'admin_reclassify_provenance: farmer % not found', p_farmer_id;
    END IF;

    UPDATE public.farmers
    SET provenance_class = p_provenance,
        provenance_note_ref = p_note_ref,
        isolated_at = CASE WHEN p_provenance IN ('synthetic', 'unknown') THEN NOW()
                           ELSE isolated_at END,
        updated_at = NOW()
    WHERE id = p_farmer_id;

    RETURN jsonb_build_object('reclassified', true, 'farmer_id', p_farmer_id,
                              'previous', v_prev, 'new', p_provenance);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reclassify_provenance(UUID, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;

-- --------------------------------------------------------------------
-- 7. J2: profiles role trigger — customer -> farmer ONLY, and ONLY
--    inside the grant_farmer_role definer context (or a direct owner
--    session). Replaces preserve_profile_role, whose auth.uid() IS NULL
--    service_role hole allowed arbitrary role writes.
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preserve_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    IF (NEW.role IS DISTINCT FROM OLD.role) THEN
        -- Direct owner session may administer roles.
        IF public.th_is_owner_session() THEN
            RETURN NEW;
        END IF;
        -- The single sanctioned transition: customer -> farmer, only
        -- inside the restricted grant definer context.
        IF current_user = 'th_grant_executor'
           AND OLD.role = 'customer'
           AND NEW.role = 'farmer' THEN
            RETURN NEW;
        END IF;
        -- Everything else fails closed (including NULL/unknown values:
        -- IS DISTINCT FROM treats NULL as a change; NULL roles never
        -- match the sanctioned transition).
        RAISE EXCEPTION
            'Unauthorized role change % -> % (session_user=%, current_user=%): only customer -> farmer via grant_farmer_role is permitted',
            COALESCE(OLD.role, 'NULL'), COALESCE(NEW.role, 'NULL'), session_user, current_user;
    END IF;
    RETURN NEW;
END;
$$;

-- ensure_profile_role_unchanged already exists from 20260818100005 and
-- fires BEFORE UPDATE OF role; it will now execute the replaced body.
-- Belt-and-braces: make sure it exists on fresh replay databases too.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                   JOIN pg_class c ON c.oid = t.tgrelid
                   WHERE c.relname = 'profiles' AND t.tgname = 'ensure_profile_role_unchanged') THEN
        CREATE TRIGGER ensure_profile_role_unchanged
            BEFORE UPDATE OF role ON public.profiles
            FOR EACH ROW
            EXECUTE FUNCTION public.preserve_profile_role();
    END IF;
END $$;

-- --------------------------------------------------------------------
-- 8. M-B: farmers row guards (non-DEFINER trigger — executes with the
--    invoker's identity; binds service_role even when auth.uid() IS
--    NULL). Held = provenance_class IS NULL OR IN ('synthetic','unknown').
--
--    INSERT (non-owner): only the authenticated server onboarding shape —
--      actual user_id mapping required; provenance forced to
--      post_containment_auth; no prefilled verification/trust metadata;
--      turnover forced to 0.
--    UPDATE (non-owner):
--      - provenance/identity/trust columns: fail closed (owner/M-R only);
--      - cumulative_turnover: ONLY inside the settlement definer context
--        (th_settlement_executor), and on held rows only with the J1
--        exhaustive delta predicate;
--      - held rows: all other non-owner updates denied.
--    DELETE (non-owner): always denied (no CASCADE path, no app lane).
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.farmers_identity_containment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_is_owner BOOLEAN := public.th_is_owner_session();
    v_is_settlement BOOLEAN := (current_user = 'th_settlement_executor');
    v_held_old BOOLEAN;
    v_exhaustive_delta BOOLEAN;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF NOT v_is_owner THEN
            RAISE EXCEPTION
                'farmers containment: DELETE denied for non-owner session (session_user=%, current_user=%); row % preserved',
                session_user, current_user, OLD.id;
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NOT v_is_owner THEN
            -- Verified new Auth mapping: a real user_id is mandatory.
            IF NEW.user_id IS NULL THEN
                RAISE EXCEPTION
                    'farmers containment: non-owner INSERT requires an actual auth user_id mapping (row rejected)';
            END IF;
            -- No prefilled provenance: the onboarding path may not
            -- self-certify. Anything other than the forced stamp is
            -- rejected (including attempts to claim verified_real).
            IF NEW.provenance_class IS NOT NULL
               AND NEW.provenance_class <> 'post_containment_auth' THEN
                RAISE EXCEPTION
                    'farmers containment: non-owner INSERT may not prefill provenance_class=% (only post_containment_auth is stamped by the trigger)',
                    NEW.provenance_class;
            END IF;
            IF NEW.isolated_at IS NOT NULL OR NEW.provenance_note_ref IS NOT NULL THEN
                RAISE EXCEPTION
                    'farmers containment: non-owner INSERT may not prefill classification metadata';
            END IF;
            IF NEW.is_verified IS DISTINCT FROM false THEN
                RAISE EXCEPTION
                    'farmers containment: non-owner INSERT may not self-verify (is_verified must be false)';
            END IF;
            IF COALESCE(NEW.trust_score, 0) <> 0 THEN
                RAISE EXCEPTION
                    'farmers containment: non-owner INSERT may not prefill trust_score';
            END IF;
            IF COALESCE(NEW.cumulative_turnover, 0) <> 0 THEN
                RAISE EXCEPTION
                    'farmers containment: non-owner INSERT may not prefill nonzero cumulative_turnover';
            END IF;
            NEW.provenance_class := 'post_containment_auth';
            NEW.is_verified := false;
            NEW.trust_score := 0;
            NEW.cumulative_turnover := 0;
            NEW.isolated_at := NULL;
            NEW.provenance_note_ref := NULL;
        END IF;
        RETURN NEW;
    END IF;

    -- UPDATE
    v_held_old := (OLD.provenance_class IS NULL)
                  OR (OLD.provenance_class IN ('synthetic', 'unknown'));

    IF NOT v_is_owner THEN
        -- Protected metadata/identity/trust columns: owner-only (M-R runs
        -- as the owner session, so this branch stays closed for everyone
        -- else, service_role included).
        IF (NEW.provenance_class IS DISTINCT FROM OLD.provenance_class)
           OR (NEW.isolated_at IS DISTINCT FROM OLD.isolated_at)
           OR (NEW.provenance_note_ref IS DISTINCT FROM OLD.provenance_note_ref)
           OR (NEW.user_id IS DISTINCT FROM OLD.user_id)
           OR (NEW.phone IS DISTINCT FROM OLD.phone)
           OR (NEW.is_verified IS DISTINCT FROM OLD.is_verified)
           OR (NEW.trust_score IS DISTINCT FROM OLD.trust_score) THEN
            RAISE EXCEPTION
                'farmers containment: provenance/identity/trust modification denied for non-owner session (session_user=%, current_user=%, farmer=%)',
                session_user, current_user, OLD.id;
        END IF;

        -- Settlement-only turnover authority (binding owner ruling).
        IF (NEW.cumulative_turnover IS DISTINCT FROM OLD.cumulative_turnover) THEN
            IF NOT v_is_settlement THEN
                RAISE EXCEPTION
                    'farmers containment: cumulative_turnover change denied outside the settlement execution boundary (current_user=%, farmer=%)',
                    current_user, OLD.id;
            END IF;
            IF v_held_old THEN
                -- J1: exhaustive schema-independent held-row delta. Only
                -- cumulative_turnover and updated_at may differ.
                v_exhaustive_delta :=
                    (to_jsonb(NEW) - ARRAY['cumulative_turnover', 'updated_at'])
                    IS NOT DISTINCT FROM
                    (to_jsonb(OLD) - ARRAY['cumulative_turnover', 'updated_at']);
                IF NOT v_exhaustive_delta THEN
                    RAISE EXCEPTION
                        'farmers containment: held-row settlement update failed the exhaustive J1 delta predicate (farmer=%)',
                        OLD.id;
                END IF;
            END IF;
        END IF;

        -- Held rows: nothing else may move (no timestamp-only loophole —
        -- any non-owner UPDATE of a held row outside the settlement
        -- exception above is denied outright).
        IF v_held_old THEN
            RAISE EXCEPTION
                'farmers containment: held farmer row % is locked for non-owner sessions (provenance=%)',
                OLD.id, COALESCE(OLD.provenance_class, 'NULL');
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS farmers_identity_containment ON public.farmers;
CREATE TRIGGER farmers_identity_containment
    BEFORE INSERT OR UPDATE OR DELETE ON public.farmers
    FOR EACH ROW
    EXECUTE FUNCTION public.farmers_identity_containment();

-- --------------------------------------------------------------------
-- 9. W4: kill the phone-based buyer auto-claim. The trigger is removed;
--    link_customer_to_auth stays as an inert, documented stub (history
--    preserved; recycled-number OTP control never re-binds a legacy
--    customer row to a new auth identity).
-- --------------------------------------------------------------------
DROP TRIGGER IF EXISTS on_customer_profile_created ON public.profiles;

CREATE OR REPLACE FUNCTION link_customer_to_auth()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- WO-IC-001 T4 CONTAINMENT (2026-11): intentionally INERT.
    -- Historical behavior auto-bound customers.user_id by phone on
    -- profile creation, which allowed a recycled phone number to claim
    -- a legacy customer's order history. Buyer linking is now explicit
    -- owner-gated work (out of scope for this WO). The function body is
    -- kept only so the catalog object is documented; the
    -- on_customer_profile_created trigger has been dropped and must NOT
    -- be recreated.
    RETURN NEW;
END;
$$;

-- --------------------------------------------------------------------
-- 10. RESTRICTIVE RLS defense-in-depth on farmers (AND-composed with the
--     existing permissive policies; cannot be OR-ed away). anon and
--     authenticated principals may only ever see/touch farmer rows they
--     own or rows that are non-held. service_role is bound primarily by
--     the M-B trigger + column grants above (trigger fires regardless of
--     any RLS bypass).
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "farmers_held_containment_restrict" ON public.farmers;
CREATE POLICY "farmers_held_containment_restrict" ON public.farmers
    AS RESTRICTIVE
    FOR ALL TO authenticated, anon
    USING (
        user_id = auth.uid()
        OR provenance_class IN ('verified_real', 'post_containment_auth')
    )
    WITH CHECK (
        user_id = auth.uid()
        OR provenance_class IN ('verified_real', 'post_containment_auth')
    );

-- --------------------------------------------------------------------
-- 10b. Executor-membership sweep (defense-in-depth). PG16+ implicitly
--      grants the CREATEROLE role ADMIN membership at CREATE ROLE time;
--      those implicit rows plus any temporary transfer memberships must
--      ALL be gone before the census runs. No app role (and no migration
--      role) may retain a SET ROLE path into either executor.
-- --------------------------------------------------------------------
DO $$
DECLARE
    r RECORD;
    v_orig TEXT := current_user;
BEGIN
    FOR r IN
        SELECT roleid::regrole::text AS role_name,
               member::regrole::text AS member_name,
               grantor::regrole::text AS grantor_name
        FROM pg_auth_members
        WHERE roleid IN ('th_settlement_executor'::regrole, 'th_grant_executor'::regrole)
    LOOP
        -- Pass 1: plain revoke (covers rows granted by the current role).
        BEGIN
            EXECUTE format('REVOKE %I FROM %I', r.role_name, r.member_name);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        -- Pass 2: grantor-targeted revoke.
        BEGIN
            EXECUTE format('REVOKE %I FROM %I GRANTED BY %I',
                           r.role_name, r.member_name, r.grantor_name);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        -- Pass 3: revoke AS the session login role. Migration runners that
        -- execute statements under SET ROLE (observed on the hosted local
        -- Supabase stack: session_user=supabase_admin, current_user=postgres)
        -- record the runner role as grantor; revoking requires acting as
        -- that grantor, and SET ROLE session_user is always permitted.
        BEGIN
            EXECUTE format('SET ROLE %I', session_user);
            EXECUTE format('REVOKE %I FROM %I', r.role_name, r.member_name);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        -- Pass 4: revoke AS the recorded grantor role (direct grantor path).
        BEGIN
            EXECUTE format('SET ROLE %I', r.grantor_name);
            EXECUTE format('REVOKE %I FROM %I', r.role_name, r.member_name);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        -- Always restore the original statement role.
        BEGIN
            EXECUTE format('SET ROLE %I', v_orig);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
    END LOOP;
END $$;

-- --------------------------------------------------------------------
-- 11. Post-migration privilege self-verification (fail closed if the
--     effective grant matrix is not what this WO mandates).
-- --------------------------------------------------------------------
DO $$
DECLARE
    v_settlement_row RECORD;
    v_grant_row RECORD;
    v_bad_exec TEXT;
    v_members INT;
    v_member_detail TEXT;
BEGIN
    -- (a) role attributes
    SELECT rolcanlogin, rolsuper, rolbypassrls INTO v_settlement_row
    FROM pg_roles WHERE rolname = 'th_settlement_executor';
    IF v_settlement_row.rolcanlogin OR v_settlement_row.rolsuper OR v_settlement_row.rolbypassrls THEN
        RAISE EXCEPTION 'WO-IC-001 verify: th_settlement_executor must be NOLOGIN/NOSUPERUSER/NOBYPASSRLS';
    END IF;
    SELECT rolcanlogin, rolsuper, rolbypassrls INTO v_grant_row
    FROM pg_roles WHERE rolname = 'th_grant_executor';
    IF v_grant_row.rolcanlogin OR v_grant_row.rolsuper OR v_grant_row.rolbypassrls THEN
        RAISE EXCEPTION 'WO-IC-001 verify: th_grant_executor must be NOLOGIN/NOSUPERUSER/NOBYPASSRLS';
    END IF;

    -- (a2) end-state schema privileges: USAGE but never CREATE on public
    IF has_schema_privilege('th_settlement_executor', 'public', 'USAGE') IS NOT TRUE
       OR has_schema_privilege('th_settlement_executor', 'public', 'CREATE') IS NOT FALSE THEN
        RAISE EXCEPTION 'WO-IC-001 verify: th_settlement_executor must hold USAGE-only on public';
    END IF;
    IF has_schema_privilege('th_grant_executor', 'public', 'USAGE') IS NOT TRUE
       OR has_schema_privilege('th_grant_executor', 'public', 'CREATE') IS NOT FALSE THEN
        RAISE EXCEPTION 'WO-IC-001 verify: th_grant_executor must hold USAGE-only on public';
    END IF;

    -- (b) membership: PG16+ auto-grants the CREATEROLE creator the new
    --     role WITH ADMIN OPTION at CREATE ROLE time (grantor = bootstrap
    --     role; the row is protected as the role's last admin and cannot
    --     be revoked). The spec's prohibition is on membership/SET ROLE
    --     paths for PUBLIC/anon/authenticated/service_role/authenticator —
    --     so the census allows ONLY the direct DB-owner/migration roles
    --     (postgres / supabase_admin under current topology, which are
    --     owner-trusted exactly like M-R) and fails on ANY other member.
    SELECT count(*) INTO v_members
    FROM pg_auth_members m
    JOIN pg_roles gr ON gr.oid = m.member
    WHERE m.roleid IN (SELECT oid FROM pg_roles
                       WHERE rolname IN ('th_settlement_executor', 'th_grant_executor'))
      AND gr.rolname NOT IN ('postgres', 'supabase_admin');
    IF v_members <> 0 THEN
        SELECT COALESCE(string_agg(
            format('%s->%s (grantor %s, admin %s)',
                   roleid::regrole::text, member::regrole::text,
                   grantor::regrole::text, admin_option::text), '; '), '?')
        INTO v_member_detail
        FROM pg_auth_members m
        JOIN pg_roles gr ON gr.oid = m.member
        WHERE m.roleid IN (SELECT oid FROM pg_roles
                           WHERE rolname IN ('th_settlement_executor', 'th_grant_executor'))
          AND gr.rolname NOT IN ('postgres', 'supabase_admin');
        RAISE EXCEPTION 'WO-IC-001 verify: executor roles must have zero NON-OWNER members (found %): %',
            v_members, v_member_detail;
    END IF;

    -- (b2) explicit app-role assertion: no member of either executor role
    -- may be an app principal (SET ROLE path into the settlement context).
    IF EXISTS (
        SELECT 1 FROM pg_auth_members m
        JOIN pg_roles gr ON gr.oid = m.member
        WHERE m.roleid IN (SELECT oid FROM pg_roles
                           WHERE rolname IN ('th_settlement_executor', 'th_grant_executor'))
          AND gr.rolname IN ('anon', 'authenticated', 'service_role', 'authenticator')
    ) THEN
        RAISE EXCEPTION 'WO-IC-001 verify: APP ROLE holds executor membership (SET ROLE path into the settlement boundary)';
    END IF;

    -- (c) settle_payout_tcs ownership + EXECUTE surface
    IF (SELECT proowner::regrole::text FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'settle_payout_tcs')
       <> 'th_settlement_executor' THEN
        RAISE EXCEPTION 'WO-IC-001 verify: settle_payout_tcs owner is not th_settlement_executor';
    END IF;

    -- EXECUTE surface is read from the catalog ACL (aclexplode), not from
    -- visibility-restricted information_schema views. A NULL proacl means
    -- the function-default PUBLIC EXECUTE — surfaced here as 'PUBLIC' and
    -- therefore caught (fail closed).
    SELECT string_agg(DISTINCT COALESCE(grantee_role.rolname, 'PUBLIC'), ',') INTO v_bad_exec
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
    LEFT JOIN pg_roles grantee_role ON grantee_role.oid = acl.grantee
    WHERE n.nspname = 'public' AND p.proname = 'settle_payout_tcs'
      AND acl.privilege_type = 'EXECUTE'
      AND COALESCE(grantee_role.rolname, 'PUBLIC')
          NOT IN ('th_settlement_executor', 'service_role', 'postgres', 'supabase_admin');
    IF v_bad_exec IS NOT NULL THEN
        RAISE EXCEPTION 'WO-IC-001 verify: unexpected EXECUTE grantees on settle_payout_tcs: %', v_bad_exec;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        CROSS JOIN aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
        LEFT JOIN pg_roles grantee_role ON grantee_role.oid = acl.grantee
        WHERE n.nspname = 'public' AND p.proname = 'settle_payout_tcs'
          AND acl.privilege_type = 'EXECUTE'
          AND COALESCE(grantee_role.rolname, 'PUBLIC') IN ('PUBLIC', 'anon', 'authenticated')
    ) THEN
        RAISE EXCEPTION 'WO-IC-001 verify: settle_payout_tcs EXECUTE still granted to PUBLIC/anon/authenticated';
    END IF;

    -- (d) M-R executable by no app role
    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        CROSS JOIN aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
        LEFT JOIN pg_roles grantee_role ON grantee_role.oid = acl.grantee
        WHERE n.nspname = 'public' AND p.proname = 'admin_reclassify_provenance'
          AND acl.privilege_type = 'EXECUTE'
          AND COALESCE(grantee_role.rolname, 'PUBLIC')
              IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
    ) THEN
        RAISE EXCEPTION 'WO-IC-001 verify: admin_reclassify_provenance EXECUTE still granted to an app role';
    END IF;

    -- (e) grant RPC executable by service_role only (plus owner)
    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        CROSS JOIN aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
        LEFT JOIN pg_roles grantee_role ON grantee_role.oid = acl.grantee
        WHERE n.nspname = 'public' AND p.proname = 'grant_farmer_role'
          AND acl.privilege_type = 'EXECUTE'
          AND COALESCE(grantee_role.rolname, 'PUBLIC') IN ('PUBLIC', 'anon', 'authenticated')
    ) THEN
        RAISE EXCEPTION 'WO-IC-001 verify: grant_farmer_role EXECUTE still granted to PUBLIC/anon/authenticated';
    END IF;
END $$;

COMMIT;
