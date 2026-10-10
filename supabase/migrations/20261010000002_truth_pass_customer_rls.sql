-- ====================================================================
-- Jayeon OS: Truth Pass — Batch D1 (Customer Retention Loop)
-- File: 20261010000002_truth_pass_customer_rls.sql
-- Mandate: issue #103 unified P0 Truth Pass (architect ruling recorded
--          in Z's consensus-close comment 6099189156: customer_id write
--          at checkout already exists in process_checkout /
--          process_guest_checkout RPCs — what is missing is the READ
--          policy, so /account order history is empty for everyone).
-- Domain: orders RLS — customer-side SELECT policy.
-- Reversibility: DROP POLICY "Customers read own orders" ON orders;
-- Reversibility: nothing else in this file.
-- Falsifier: as an authenticated customer with ≥1 order (customer_id
--   linked via customers.user_id = auth.uid()), a Supabase anon-session
--   select on orders filtered by the account page query must return
--   rows; before this policy it returns 0 rows (RLS deny).
-- Note: mirrors the exact customer shape already shipped for
--   order_items ("owner_reads_own_order_items",
--   20260825000000_add_missing_rls.sql:269) — same join, same role.
-- ====================================================================

-- Customer-side read policy: a logged-in user may read orders whose
-- customer row is linked to their auth.uid(). Guests (no auth.uid())
-- are denied — they use the tokenized /track/<orderId> flow instead.
DROP POLICY IF EXISTS "Customers read own orders" ON public.orders;
CREATE POLICY "Customers read own orders" ON public.orders
    FOR SELECT TO authenticated
    USING (
        customer_id IN (
            SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid()
        )
    );
