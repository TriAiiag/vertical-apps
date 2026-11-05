-- ============================================================================
-- 20260825000000_add_missing_rls.sql  (CORRECTED + EXTENDED)
--
-- PURPOSE: Enable RLS + policies for every table in the canonical migration
-- chain that currently has NO RLS — i.e. readable/writable by anyone holding
-- the public anon key (which ships in client bundles).
--
-- CORRECTIONS vs the external submission this file replaces:
--   1. The submission's admin policies referenced `public.user_roles` — a
--      table that exists ONLY in the never-consolidated scripts/sql/23.0.
--      On a fresh `supabase db reset` (as run by db-security-lint.yml),
--      CREATE POLICY would fail and the migration would abort. Fixed: use
--      the repo's own convention from 20260818100003 —
--      `auth.jwt() -> 'app_metadata' ->> 'role'`.
--   2. The submission covered 14 entries (11 base tables + 3 partitions).
--      A full chain audit found 24 base tables without RLS. This migration
--      covers ALL of them, including the highest-sensitivity ones the
--      submission missed: `customers` (PII), `arbiter_decisions`
--      (voice transcripts + fraud telemetry), `scan_sessions` (tokens),
--      `products`, `order_items`, `knowledge_vault`, `disease_detections`,
--      `advisory_logs` (companion chat = PII), `sovereign_plots` (GPS),
--      `farmer_notifications`, `checkout_idempotency`, `coupon_reservations`,
--      `simulation_state`.
--
-- SAFETY NOTES:
--   - `handle_new_user()` and `link_customer_to_auth()` triggers are
--     SECURITY DEFINER — they bypass RLS, so signup/customer-linking is
--     unaffected by RLS on `customers` / `profiles`.
--   - All RPCs (process_checkout, consume_scan_session, etc.) are SECURITY
--     DEFINER — unaffected by these policies.
--   - Storefront product reads (anon key) keep working: `products` gets a
--     public-read policy for active listings.
--
-- LAW COMPLIANCE (CLAUDE.md):
--   - Idempotent (IF EXISTS / pg_policies guards).
--   - Policies use auth.uid() / JWT claims — never caller-supplied data.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Phase 1: Enable RLS on ALL 24 unprotected tables
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    t TEXT;
    rls_tables TEXT[] := ARRAY[
        -- from the external submission (verified)
        'discount_codes', 'discount_code_uses', 'escrow_ledger',
        'farm_expenses', 'geo_cache', 'harvest_logs',
        'intelligence_vault_partitioned', 'iv_2026_06',
        'iv_2026_07', 'iv_2026_08', 'listing_readiness_rules',
        'order_status_history', 'processed_webhooks', 'voice_signatures',
        -- extension: found by full-chain audit (missed by the submission)
        'advisory_logs', 'arbiter_decisions', 'checkout_idempotency',
        'coupon_reservations', 'customers', 'disease_detections',
        'farmer_notifications', 'knowledge_vault', 'order_items',
        'products', 'scan_sessions', 'simulation_state', 'sovereign_plots'
    ];
BEGIN
    FOREACH t IN ARRAY rls_tables LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = t
        ) THEN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
            RAISE NOTICE 'Enabled RLS on: %', t;
        ELSE
            RAISE NOTICE 'Skipped (table not found): %', t;
        END IF;
    END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- Phase 2: Policies
-- ----------------------------------------------------------------------------

-- 1. discount_codes — public read (active), admin write (FIXED: app_metadata
--    role claim, not the nonexistent user_roles table)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'discount_codes' AND policyname = 'public_read_active_discount_codes') THEN
        CREATE POLICY public_read_active_discount_codes ON public.discount_codes
            FOR SELECT TO authenticated USING (is_active = true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'discount_codes' AND policyname = 'admin_manage_discount_codes') THEN
        CREATE POLICY admin_manage_discount_codes ON public.discount_codes
            FOR ALL TO authenticated
            USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
            WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
    END IF;
END $$;

-- 2. discount_code_uses — owner read (via order ownership), service write
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'discount_code_uses' AND policyname = 'owner_reads_own_discount_uses') THEN
        CREATE POLICY owner_reads_own_discount_uses ON public.discount_code_uses
            FOR SELECT TO authenticated
            USING (order_id IN (
                SELECT o.id FROM public.orders o
                WHERE o.customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid())
            ));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'discount_code_uses' AND policyname = 'service_role_all_discount_code_uses') THEN
        CREATE POLICY service_role_all_discount_code_uses ON public.discount_code_uses
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 3. escrow_ledger — service_role only (financial ledger)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'escrow_ledger' AND policyname = 'service_role_all_escrow') THEN
        CREATE POLICY service_role_all_escrow ON public.escrow_ledger
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 4. farm_expenses — owner read/write
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'farm_expenses' AND policyname = 'owner_manages_farm_expenses') THEN
        CREATE POLICY owner_manages_farm_expenses ON public.farm_expenses
            FOR ALL TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()))
            WITH CHECK (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
END $$;

-- 5. geo_cache — public read (spatial cache), service write
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'geo_cache' AND policyname = 'public_read_geo_cache') THEN
        CREATE POLICY public_read_geo_cache ON public.geo_cache
            FOR SELECT TO authenticated USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'geo_cache' AND policyname = 'service_role_write_geo_cache') THEN
        CREATE POLICY service_role_write_geo_cache ON public.geo_cache
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 6. harvest_logs — owner read/write
-- r241 repair: prod harvest_logs is android_id-keyed (android_id, crop_tag,
-- latitude, longitude, telugu_notes, image_url, captured_at) with no farmer_id.
-- The owner policy below requires farmer_id; add it (nullable — the 13 legacy
-- rows stay NULL and simply don't match until backfilled).
-- r242 repair (review P2): every FK gets its index (AGENTS.md §5) — the
-- owner policy filters on farmer_id and farmer deletes cascade-scan the
-- child table without it. The 13 legacy NULL-owner rows are deliberately
-- left unmatched by the owner policy: they were captured against an
-- android_id identity that predates farmer accounts, no farmer has ever
-- seen them through the app, and inventing ownership would be worse than
-- the gap. service_role (RLS-bypassing, the platform's own surface)
-- retains full access for the eventual explicit backfill or archival.
ALTER TABLE public.harvest_logs ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers(id);
CREATE INDEX IF NOT EXISTS idx_harvest_logs_farmer_id ON public.harvest_logs(farmer_id);
-- r241 repair: scan_sessions.farmer_id is TEXT in prod (0 rows) while the policy
-- below compares it to farmers.id (uuid). Same conversion as arbiter_decisions.
DO $$ BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = 'public.scan_sessions'::regclass
          AND a.attname = 'farmer_id' AND a.atttypid = 'text'::regtype
    ) THEN
        ALTER TABLE public.scan_sessions
            ALTER COLUMN farmer_id TYPE uuid USING farmer_id::uuid;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'harvest_logs' AND policyname = 'owner_manages_harvest_logs') THEN
        CREATE POLICY owner_manages_harvest_logs ON public.harvest_logs
            FOR ALL TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()))
            WITH CHECK (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
END $$;

-- 7-10. intelligence_vault_partitioned + partitions — service_role only
DO $$
DECLARE t TEXT;
    iv_tables TEXT[] := ARRAY['intelligence_vault_partitioned', 'iv_2026_06', 'iv_2026_07', 'iv_2026_08'];
BEGIN
    FOREACH t IN ARRAY iv_tables LOOP
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
            IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = 'service_role_all_' || t) THEN
                EXECUTE format('CREATE POLICY service_role_all_%I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);', t, t);
                RAISE NOTICE 'Added service_role policy for: %', t;
            END IF;
        END IF;
    END LOOP;
END $$;

-- 11. listing_readiness_rules — public read, admin write (FIXED claim source)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'listing_readiness_rules' AND policyname = 'public_read_listing_rules') THEN
        CREATE POLICY public_read_listing_rules ON public.listing_readiness_rules
            FOR SELECT TO authenticated USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'listing_readiness_rules' AND policyname = 'admin_manage_listing_rules') THEN
        CREATE POLICY admin_manage_listing_rules ON public.listing_readiness_rules
            FOR ALL TO authenticated
            USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
            WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
    END IF;
END $$;

-- 12. order_status_history — owner read, service write
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'order_status_history' AND policyname = 'owner_reads_order_status_history') THEN
        CREATE POLICY owner_reads_order_status_history ON public.order_status_history
            FOR SELECT TO authenticated
            USING (order_id IN (
                SELECT o.id FROM public.orders o
                WHERE o.customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid())
                   OR o.farmer_id IN (SELECT f.id FROM public.farmers f WHERE f.user_id = auth.uid())
            ));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'order_status_history' AND policyname = 'service_role_write_order_status_history') THEN
        CREATE POLICY service_role_write_order_status_history ON public.order_status_history
            FOR INSERT TO service_role WITH CHECK (true);
    END IF;
END $$;

-- 13. processed_webhooks — service_role only
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'processed_webhooks' AND policyname = 'service_role_all_processed_webhooks') THEN
        CREATE POLICY service_role_all_processed_webhooks ON public.processed_webhooks
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 14. voice_signatures — service_role only (biometric keys — highest sensitivity)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'voice_signatures' AND policyname = 'service_role_all_voice_signatures') THEN
        CREATE POLICY service_role_all_voice_signatures ON public.voice_signatures
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- ============================================================================
-- EXTENSION: the 13 tables the submission missed
-- ============================================================================

-- 15. customers — PII. Owner read only; service write. Signup-linking trigger
--     is SECURITY DEFINER and unaffected.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'customers' AND policyname = 'owner_reads_own_customer_row') THEN
        CREATE POLICY owner_reads_own_customer_row ON public.customers
            FOR SELECT TO authenticated USING (user_id = auth.uid());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'customers' AND policyname = 'service_role_all_customers') THEN
        CREATE POLICY service_role_all_customers ON public.customers
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 16. products — public read (active listings — storefront needs anon reads);
--     farmer-owner manage; admin manage.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'products' AND policyname = 'public_read_active_products') THEN
        CREATE POLICY public_read_active_products ON public.products
            FOR SELECT TO anon, authenticated USING (is_active = true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'products' AND policyname = 'owner_farmer_manages_products') THEN
        CREATE POLICY owner_farmer_manages_products ON public.products
            FOR ALL TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()))
            WITH CHECK (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'products' AND policyname = 'admin_manage_products') THEN
        CREATE POLICY admin_manage_products ON public.products
            FOR ALL TO authenticated
            USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
            WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
    END IF;
END $$;

-- 17. arbiter_decisions — farmer owner read (own scans); admin/reviewer
--     manage; service all. Contains voice transcripts + fraud telemetry.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'arbiter_decisions' AND policyname = 'owner_reads_own_arbiter_decisions') THEN
        CREATE POLICY owner_reads_own_arbiter_decisions ON public.arbiter_decisions
            FOR SELECT TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'arbiter_decisions' AND policyname = 'staff_manage_arbiter_decisions') THEN
        CREATE POLICY staff_manage_arbiter_decisions ON public.arbiter_decisions
            FOR ALL TO authenticated
            USING ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'reviewer'))
            WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'reviewer'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'arbiter_decisions' AND policyname = 'service_role_all_arbiter_decisions') THEN
        CREATE POLICY service_role_all_arbiter_decisions ON public.arbiter_decisions
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 18. order_items — owner read (customer or farmer side of the order)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'order_items' AND policyname = 'owner_reads_own_order_items') THEN
        CREATE POLICY owner_reads_own_order_items ON public.order_items
            FOR SELECT TO authenticated
            USING (order_id IN (
                SELECT o.id FROM public.orders o
                WHERE o.customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid())
                   OR o.farmer_id IN (SELECT f.id FROM public.farmers f WHERE f.user_id = auth.uid())
            ));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'order_items' AND policyname = 'service_role_all_order_items') THEN
        CREATE POLICY service_role_all_order_items ON public.order_items
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 19. scan_sessions — farmer owner read; service all (consumption is via
--     SECURITY DEFINER RPC, unaffected).
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'scan_sessions' AND policyname = 'owner_reads_own_scan_sessions') THEN
        CREATE POLICY owner_reads_own_scan_sessions ON public.scan_sessions
            FOR SELECT TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'scan_sessions' AND policyname = 'service_role_all_scan_sessions') THEN
        CREATE POLICY service_role_all_scan_sessions ON public.scan_sessions
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 20. knowledge_vault — authenticated read (remedy knowledge, not PII);
--     service write.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'knowledge_vault' AND policyname = 'authenticated_read_knowledge_vault') THEN
        CREATE POLICY authenticated_read_knowledge_vault ON public.knowledge_vault
            FOR SELECT TO authenticated USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'knowledge_vault' AND policyname = 'service_role_all_knowledge_vault') THEN
        CREATE POLICY service_role_all_knowledge_vault ON public.knowledge_vault
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 21. disease_detections — farmer owner read; service all.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'disease_detections' AND policyname = 'owner_reads_own_disease_detections') THEN
        CREATE POLICY owner_reads_own_disease_detections ON public.disease_detections
            FOR SELECT TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'disease_detections' AND policyname = 'service_role_all_disease_detections') THEN
        CREATE POLICY service_role_all_disease_detections ON public.disease_detections
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 22. advisory_logs — companion chat logs (PII): owner read; service all.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'advisory_logs' AND policyname = 'owner_reads_own_advisory_logs') THEN
        CREATE POLICY owner_reads_own_advisory_logs ON public.advisory_logs
            FOR SELECT TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'advisory_logs' AND policyname = 'service_role_all_advisory_logs') THEN
        CREATE POLICY service_role_all_advisory_logs ON public.advisory_logs
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- r241 repair: farmer_notifications.farmer_id is TEXT in prod (0 rows) — third
-- text-twin after arbiter_decisions and scan_sessions; same uuid conversion.
DO $$ BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = 'public.farmer_notifications'::regclass
          AND a.attname = 'farmer_id' AND a.atttypid = 'text'::regtype
    ) THEN
        ALTER TABLE public.farmer_notifications
            ALTER COLUMN farmer_id TYPE uuid USING farmer_id::uuid;
    END IF;
END $$;

-- 23. farmer_notifications — owner read; service all.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'farmer_notifications' AND policyname = 'owner_reads_own_notifications') THEN
        CREATE POLICY owner_reads_own_notifications ON public.farmer_notifications
            FOR SELECT TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'farmer_notifications' AND policyname = 'service_role_all_notifications') THEN
        CREATE POLICY service_role_all_notifications ON public.farmer_notifications
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 24. sovereign_plots — farmer owner manage; service all. (GPS boundaries.)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sovereign_plots' AND policyname = 'owner_manages_sovereign_plots') THEN
        CREATE POLICY owner_manages_sovereign_plots ON public.sovereign_plots
            FOR ALL TO authenticated
            USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()))
            WITH CHECK (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sovereign_plots' AND policyname = 'service_role_all_sovereign_plots') THEN
        CREATE POLICY service_role_all_sovereign_plots ON public.sovereign_plots
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 25. checkout_idempotency — service_role only (response cache).
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'checkout_idempotency' AND policyname = 'service_role_all_checkout_idempotency') THEN
        CREATE POLICY service_role_all_checkout_idempotency ON public.checkout_idempotency
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 26. coupon_reservations — service_role only (saga-managed).
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'coupon_reservations' AND policyname = 'service_role_all_coupon_reservations') THEN
        CREATE POLICY service_role_all_coupon_reservations ON public.coupon_reservations
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 27. simulation_state — service_role only (Silicon Village engine).
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'simulation_state' AND policyname = 'service_role_all_simulation_state') THEN
        CREATE POLICY service_role_all_simulation_state ON public.simulation_state
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- VERIFICATION: confirm every table now has RLS enabled
-- ----------------------------------------------------------------------------
DO $$
DECLARE r RECORD; missing_count INTEGER := 0;
BEGIN
    FOR r IN (
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public'
        AND tablename IN (
            'discount_codes', 'discount_code_uses', 'escrow_ledger',
            'farm_expenses', 'geo_cache', 'harvest_logs',
            'intelligence_vault_partitioned', 'iv_2026_06',
            'iv_2026_07', 'iv_2026_08', 'listing_readiness_rules',
            'order_status_history', 'processed_webhooks', 'voice_signatures',
            'advisory_logs', 'arbiter_decisions', 'checkout_idempotency',
            'coupon_reservations', 'customers', 'disease_detections',
            'farmer_notifications', 'knowledge_vault', 'order_items',
            'products', 'scan_sessions', 'simulation_state', 'sovereign_plots'
        )
    ) LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = r.tablename AND rowsecurity = true) THEN
            RAISE WARNING 'RLS still not enabled on: %', r.tablename;
            missing_count := missing_count + 1;
        END IF;
    END LOOP;
    IF missing_count = 0 THEN
        RAISE NOTICE 'All listed tables now have RLS enabled';
    ELSE
        RAISE EXCEPTION '% tables still missing RLS', missing_count;
    END IF;
END $$;
