-- Sprint E: Harden permissive RLS policies
-- Replaces USING (true) on service-role-only tables with explicit role checks

-- ─── PROFILES ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Service role" ON public.profiles;
DROP POLICY IF EXISTS "Owner reads own profile" ON public.profiles;
CREATE POLICY "Owner reads own profile"
    ON public.profiles FOR SELECT
    USING (auth.uid() = id);

DROP POLICY IF EXISTS "Owner updates own profile" ON public.profiles;
CREATE POLICY "Owner updates own profile"
    ON public.profiles FOR UPDATE
    USING (auth.uid() = id);

-- ─── FARMERS ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Service role farmers" ON public.farmers;
DROP POLICY IF EXISTS "Farmer reads own record" ON public.farmers;
CREATE POLICY "Farmer reads own record"
    ON public.farmers FOR SELECT
    USING (auth.uid() = id);

DROP POLICY IF EXISTS "Farmer updates own record" ON public.farmers;
CREATE POLICY "Farmer updates own record"
    ON public.farmers FOR UPDATE
    USING (auth.uid() = id);

-- ─── ADDRESS BOOK (if table exists) ─────────────────────────────────────────
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'address_book') THEN
        ALTER TABLE public.address_book ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
        DROP POLICY IF EXISTS "address_book_service_role" ON public.address_book;
        DROP POLICY IF EXISTS "User owns addresses" ON public.address_book;
        EXECUTE 'CREATE POLICY "User owns addresses" ON public.address_book FOR ALL USING (auth.uid() = user_id)';
    END IF;
END $$;

-- ─── WISHLISTS (if table exists) ────────────────────────────────────────────
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'wishlists') THEN
        ALTER TABLE public.wishlists ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
        DROP POLICY IF EXISTS "wishlists_service_role" ON public.wishlists;
        DROP POLICY IF EXISTS "User owns wishlist" ON public.wishlists;
        EXECUTE 'CREATE POLICY "User owns wishlist" ON public.wishlists FOR ALL USING (auth.uid() = user_id)';
    END IF;
END $$;
