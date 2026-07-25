-- 🔧 PHASE 1 #7: Enable RLS on Critical PII Tables
--
-- PROBLEM:
--   L0-Gate-19 (RLS audit) found 28 tables without RLS policies.
--   The most critical ones (customers, orders, wallets) contain PII:
--     - customers: phone numbers, names, addresses
--     - orders: customer_id, total_amount, delivery address
--     - wallets: farmer payouts, balance
--     - disputes: customer complaints, order details
--
--   Without RLS, ANY authenticated user can read ALL rows — including
--   other customers' phone numbers. This is the #1 data breach risk.
--
-- SOLUTION:
--   Enable RLS + add admin-only policies for the 6 most critical tables.
--   (The other 22 tables will be added in follow-up migrations.)
--
-- POLICY PATTERN:
--   - SELECT: admin-only (customer data is read via server-side admin client,
--     which bypasses RLS — so this policy is for defense-in-depth)
--   - INSERT/UPDATE/DELETE: admin-only
--
--   Customer-role access (e.g., a customer reading their own orders) should
--   be done via server-side routes that filter by customer_id, NOT via RLS.
--   This is because the customer app uses the anon key (no JWT with
--   customer_id), so RLS can't distinguish "my orders" from "all orders".
--
--   Future: when Auth.js issues JWTs with customer_id claim, tighten these
--   policies to allow customer-role SELECT where customer_id = auth.uid().

-- ═══════════════════════════════════════════════════════════════
-- 1. CUSTOMERS (most critical — phone numbers + names + addresses)
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customers_admin_read" ON customers;
CREATE POLICY "customers_admin_read" ON customers
    FOR SELECT TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "customers_admin_insert" ON customers;
CREATE POLICY "customers_admin_insert" ON customers
    FOR INSERT TO authenticated
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "customers_admin_update" ON customers;
CREATE POLICY "customers_admin_update" ON customers
    FOR UPDATE TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "customers_admin_delete" ON customers;
CREATE POLICY "customers_admin_delete" ON customers
    FOR DELETE TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ═══════════════════════════════════════════════════════════════
-- 2. ORDERS (customer_id + total_amount + delivery address)
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "orders_admin_read" ON orders;
CREATE POLICY "orders_admin_read" ON orders
    FOR SELECT TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "orders_admin_insert" ON orders;
CREATE POLICY "orders_admin_insert" ON orders
    FOR INSERT TO authenticated
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "orders_admin_update" ON orders;
CREATE POLICY "orders_admin_update" ON orders
    FOR UPDATE TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ═══════════════════════════════════════════════════════════════
-- 3. ORDER_ITEMS (product_id + quantity + price — links to orders)
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "order_items_admin_read" ON order_items;
CREATE POLICY "order_items_admin_read" ON order_items
    FOR SELECT TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "order_items_admin_insert" ON order_items;
CREATE POLICY "order_items_admin_insert" ON order_items
    FOR INSERT TO authenticated
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "order_items_admin_update" ON order_items;
CREATE POLICY "order_items_admin_update" ON order_items
    FOR UPDATE TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ═══════════════════════════════════════════════════════════════
-- 4. WALLETS (farmer balance — financial data)
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wallets_admin_read" ON wallets;
CREATE POLICY "wallets_admin_read" ON wallets
    FOR SELECT TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "wallets_admin_write" ON wallets;
CREATE POLICY "wallets_admin_write" ON wallets
    FOR ALL TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ═══════════════════════════════════════════════════════════════
-- 5. WALLET_TRANSACTIONS (payout history — financial data)
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wallet_transactions_admin_read" ON wallet_transactions;
CREATE POLICY "wallet_transactions_admin_read" ON wallet_transactions
    FOR SELECT TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "wallet_transactions_admin_write" ON wallet_transactions;
CREATE POLICY "wallet_transactions_admin_write" ON wallet_transactions
    FOR ALL TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ═══════════════════════════════════════════════════════════════
-- 6. DISPUTES (customer complaints — PII + order details)
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE disputes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "disputes_admin_read" ON disputes;
CREATE POLICY "disputes_admin_read" ON disputes
    FOR SELECT TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "disputes_admin_write" ON disputes;
CREATE POLICY "disputes_admin_write" ON disputes
    FOR ALL TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ═══════════════════════════════════════════════════════════════
-- REMAINING TABLES (22 — to be added in follow-up migrations)
-- ═══════════════════════════════════════════════════════════════
--
-- The following tables still lack RLS (tracked by L0-Gate-19):
--   voice_signatures, checkout_idempotency, listing_readiness_rules,
--   scan_reviews, clusters, cluster_members, intelligence_vault_partitioned,
--   iv_2026_06/07/08, scan_sessions, delivery_slots, disease_alerts,
--   logistics_partners, harvest_logs, biological_formulas,
--   ai_security_policies, health_conditions_mapping,
--   neighborhood_clusters, group_buy_orders,
--   jayeone_intelligence_vault, asus_tuf_hardware_logs
--
-- Priority order for follow-up:
--   1. wallet_ledgers (financial — same pattern as wallets)
--   2. platform_expenses (already has RLS — verify)
--   3. webhook_events (idempotency — admin-only)
--   4. webhook_dead_letter (admin-only)
--   5. ... (rest in batches of 5-10)
