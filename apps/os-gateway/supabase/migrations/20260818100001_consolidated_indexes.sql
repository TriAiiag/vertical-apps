-- ====================================================================
-- Jayeon OS: Consolidated Indexes Migration
-- File: 20260818100001_consolidated_indexes.sql
-- Domain: Foreign Key B-Trees, Lookup Paths, Composite Performance Indexes
-- ====================================================================

-- 1. Foreign Key Performance Indexes (from 43.0, 41.0)
CREATE INDEX IF NOT EXISTS idx_farmers_cluster_id ON public.farmers (cluster_id);
CREATE INDEX IF NOT EXISTS idx_products_cluster_id ON public.products (cluster_id);
CREATE INDEX IF NOT EXISTS idx_products_farmer_id ON public.products (farmer_id);
CREATE INDEX IF NOT EXISTS idx_orders_cluster_id ON public.orders (cluster_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON public.orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items (product_id);

-- 2. Dispute & Human Review Indexes (from 36.0, 37.0)
CREATE INDEX IF NOT EXISTS idx_scan_reviews_scan_id ON public.scan_reviews (scan_id);
CREATE INDEX IF NOT EXISTS idx_scan_reviews_reviewer ON public.scan_reviews (reviewer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_order_id ON public.disputes (order_id);
CREATE INDEX IF NOT EXISTS idx_disputes_farmer_id ON public.disputes (farmer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_buyer_id ON public.disputes (buyer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_status ON public.disputes (status);

-- 3. Farm Plot & Family Member Indexes (from 51.0, 55.0)
-- r241 repair: idx_family_members_farmer_id below needs farmer_id, which prod's
-- family_members lacks (only user_id exists). Add it alongside user_id.
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers (id);
CREATE INDEX IF NOT EXISTS idx_farm_plots_farmer_id ON public.farm_plots (farmer_id);
CREATE INDEX IF NOT EXISTS idx_family_members_farmer_id ON public.family_members (farmer_id);
CREATE INDEX IF NOT EXISTS idx_family_members_user_id ON public.family_members (user_id);

-- 4. Rate Limiting & Webhook Idempotency Indexes (from 15.0, 15.1)
ALTER TABLE public.rate_limits ADD COLUMN IF NOT EXISTS ip TEXT;
ALTER TABLE public.rate_limits ADD COLUMN IF NOT EXISTS endpoint TEXT;
CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_endpoint ON public.rate_limits (ip, endpoint);
-- r242 repair (review P1, clean-install break): the r241 shape indexed
-- razorpay_event_id, which only exists in the OFF-BOOK prod table. The
-- clean chain (20260818100000) creates processed_webhooks(event_id), and
-- the deployed webhook writer inserts/selects event_id — the canonical
-- contract is event_id everywhere. Converge the drifted prod shape with
-- a guarded rename (constraints and indexes follow the column), then
-- index the canonical column unconditionally. Both histories land on
-- ONE schema; the drift monitor keeps watching the result.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'processed_webhooks'
          AND column_name = 'razorpay_event_id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'processed_webhooks'
          AND column_name = 'event_id'
    ) THEN
        ALTER TABLE public.processed_webhooks
            RENAME COLUMN razorpay_event_id TO event_id;
    END IF;
END
$$;
CREATE INDEX IF NOT EXISTS idx_processed_webhooks_event ON public.processed_webhooks (event_id);
CREATE INDEX IF NOT EXISTS idx_checkout_idempotency_created ON public.checkout_idempotency (created_at);

-- 5. Product Quality & Lifecycle Queries (from 12.0, 16.0)
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_products_status_active ON public.products (status) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_products_is_active ON public.products (is_active) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_arbiter_decisions_farmer_created ON public.arbiter_decisions (farmer_id, created_at DESC);
