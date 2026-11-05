-- ReBAC and Storage Objects RLS Policies
-- r241 repair: prod family_members is (id, user_id, name, age, conditions, created_at)
-- with NO phone_number — the policy below requires it. Nullable add on an empty
-- table = zero risk; preserves the ReBAC design intent (family member by phone).
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS phone_number TEXT;
-- r241 repair (falsifier N1): farmer_id must exist BEFORE the policy below references
-- it — Postgres does not validate policy subquery columns at CREATE time, so a missing
-- column silently mis-binds to the policy's own table (orders.farmer_id), neutering
-- the ReBAC clause on a single push.
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers (id);
-- r242 repair (review P1, forged membership): is_active gates every ReBAC grant
-- below. Clean installs get it from 20260810000001; the off-book prod shape does
-- not, so add it here (nullable-free: NOT NULL DEFAULT true, empty table = zero risk).
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
-- r242 repair (clean-install 42703, caught by the fail-loud db-reset lane):
-- the orders policy below references fm.user_id, which the CLEAN chain
-- only adds later (20260818100001). Alias-qualified subquery columns are
-- validated at CREATE POLICY time, so a one-pass install died with
-- SQLSTATE 42703. Add it here (the prod shape already has it; the later
-- ADD COLUMN IF NOT EXISTS becomes a no-op on both).
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers (id);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- r242 repair (clone-rehearsal finding): the off-book prod world carries
-- SELF-SERVICE family_members policies whose names no repo file knows
-- (verified live on the byte-verified clone: "Add own family" INSERT
-- WITH CHECK (auth.uid() = user_id), "See own family" SELECT). Those
-- reopen the forged-membership hole regardless of what this chain
-- creates later. Retire EVERY pre-existing policy on the table
-- (catalog-driven, so unknown off-book names cannot survive), then the
-- canonical invitation-model pair is created in 20260818100003.
DO $$
DECLARE
    rec RECORD;
BEGIN
    FOR rec IN
        SELECT policyname FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'family_members'
    LOOP
        EXECUTE format('DROP POLICY %I ON public.family_members', rec.policyname);
    END LOOP;
END
$$;

DROP POLICY IF EXISTS "Farmer reads orders" ON orders;
-- r241 repair (falsifier N1, semantics): the original second disjunct compared
-- auth.uid() IN (SELECT farmer_id ...) — a ROW-INDEPENDENT predicate: any user who
-- can insert their own family_members row (family_own policy allows it) with
-- farmer_id = their own uid would match EVERY order. Bind it to the order's farmer.
--
-- r242 repair (review P1, forged membership + P2 identity mapping):
--   * The first disjunct no longer compares auth.uid() to farmer_id — that mixes
--     the auth-user id space with the farmers.id space (farmers.id is its own
--     UUID; farmers.user_id is the auth linkage). The farmer-owner grant now
--     maps through farmers.user_id, the same pattern every other policy uses.
--   * The family grant is keyed on rows written by the FARMER OWNER only
--     (family_members writes are gated by "family_owner_manages_members" in
--     20260818100003 — a member can read their own row but can never create,
--     re-point or re-activate one). A phone match therefore proves the farmer
--     owner named this phone, not that the caller self-asserted it. A
--     user_id match additionally covers account-bound invitations. Both are
--     farmer-owner decisions, so both are trusted here.
--   * TO authenticated: the default (PUBLIC) role grant was an implicit
--     over-scope; anon has no orders business.
CREATE POLICY "Farmer reads orders" ON orders
FOR SELECT TO authenticated USING (
  farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()) OR
  farmer_id IN (
    SELECT fm.farmer_id
    FROM public.family_members fm
    WHERE
      fm.is_active
      AND (
        fm.user_id = auth.uid()
        OR (fm.phone_number IS NOT null AND fm.phone_number = auth.jwt() ->> 'phone')
      )
  )
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        BEGIN
            EXECUTE 'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
        BEGIN
            EXECUTE 'DROP POLICY IF EXISTS "Users access own uploads" ON storage.objects;';
            EXECUTE 'CREATE POLICY "Users access own uploads" ON storage.objects FOR ALL USING (bucket_id = ''public-uploads'' OR auth.uid()::text = (storage.foldername(name))[1]);';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END IF;
END $$;
