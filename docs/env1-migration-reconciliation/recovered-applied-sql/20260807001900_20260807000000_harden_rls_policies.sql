-- RECOVERED: applied SQL for remote-ledger entry 20260807001900 (ledger name: 20260807000000_harden_rls_policies)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: forensic recovery; NOT a runnable migration set; content-level source search in annex-scan-r3241.json and ../README.md
-- Sprint E: Harden permissive RLS policies
-- Replaces USING (true) on service-role-only tables with explicit role checks

-- ─── PROFILES ───────────────────────────────────────────────────────────────
-- Only the authenticated user can read their own profile.
-- Service role bypasses RLS entirely (no change needed for admin operations).
DROP POLICY IF EXISTS "Service role" ON profiles;
CREATE POLICY "Owner reads own profile"
    ON profiles FOR SELECT
    USING (auth.uid() = id);

CREATE POLICY "Owner updates own profile"
    ON profiles FOR UPDATE
    USING (auth.uid() = id);

-- ─── FARMERS ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Service role farmers" ON farmers;
CREATE POLICY "Farmer reads own record"
    ON farmers FOR SELECT
    USING (auth.uid() = id);

CREATE POLICY "Farmer updates own record"
    ON farmers FOR UPDATE
    USING (auth.uid() = id);

-- ─── ADDRESS BOOK (if table exists) ─────────────────────────────────────────
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE tablename = 'address_book') THEN
        DROP POLICY IF EXISTS "address_book_service_role" ON address_book;
        EXECUTE 'CREATE POLICY "User owns addresses" ON address_book FOR ALL USING (auth.uid() = user_id)';
    END IF;
END $$;

-- ─── WISHLISTS (if table exists) ────────────────────────────────────────────
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE tablename = 'wishlists') THEN
        DROP POLICY IF EXISTS "wishlists_service_role" ON wishlists;
        EXECUTE 'CREATE POLICY "User owns wishlist" ON wishlists FOR ALL USING (auth.uid() = user_id)';
    END IF;
END $$;
