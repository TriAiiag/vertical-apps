-- 60.0 Address Book RLS Tightening
-- The previous policy (56.0) used USING (true) which grants full public read/write/delete access.
-- This migration drops those open policies and replaces them with DENY ALL.
-- All legitimate access goes through the Next.js server-admin client which bypasses RLS.
-- Direct anonymous or authenticated DB access is now fully blocked.

DROP POLICY IF EXISTS "Anyone can read any address (RLS bypassed by server)" ON address_book;
DROP POLICY IF EXISTS "Anyone can insert any address (RLS bypassed by server)" ON address_book;
DROP POLICY IF EXISTS "Anyone can update any address (RLS bypassed by server)" ON address_book;
DROP POLICY IF EXISTS "Anyone can delete any address (RLS bypassed by server)" ON address_book;

-- Ensure RLS is enabled on the table (idempotent — safe to run even if already enabled)
ALTER TABLE address_book ENABLE ROW LEVEL SECURITY;

-- Deny all direct DB access. Service role (server-admin) bypasses RLS automatically.
CREATE POLICY "deny_all_direct_access" ON address_book
    AS RESTRICTIVE
    FOR ALL
    USING (false);
