-- ReBAC and Storage Objects RLS Policies
-- r241 repair: prod family_members is (id, user_id, name, age, conditions, created_at)
-- with NO phone_number — the policy below requires it. Nullable add on an empty
-- table = zero risk; preserves the ReBAC design intent (family member by phone).
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS phone_number TEXT;
-- r241 repair (falsifier N1): farmer_id must exist BEFORE the policy below references
-- it — Postgres does not validate policy subquery columns at CREATE time, so a missing
-- column silently mis-binds to the policy's own table (orders.farmer_id), neutering
-- the ReBAC clause on a single push.
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers(id);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers(id);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmer reads orders" ON orders;
-- r241 repair (falsifier N1, semantics): the original second disjunct compared
-- auth.uid() IN (SELECT farmer_id ...) — a ROW-INDEPENDENT predicate: any user who
-- can insert their own family_members row (family_own policy allows it) with
-- farmer_id = their own uid would match EVERY order. Bind it to the order's farmer:
-- the order is readable if its farmer has a family member matching my JWT phone.
CREATE POLICY "Farmer reads orders" ON orders
FOR SELECT USING (
    auth.uid() = farmer_id OR
    farmer_id IN (
        SELECT farmer_id FROM public.family_members WHERE phone_number = auth.jwt()->>'phone'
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
