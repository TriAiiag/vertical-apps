import os
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

# 1. Update 20260818100000_consolidated_core_entities.sql
core_file = mig_dir / "20260818100000_consolidated_core_entities.sql"
core_content = core_file.read_text(encoding="utf-8")
if "ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ACTIVE'" not in core_content:
    core_content = core_content.replace(
        "ALTER TABLE public.products\n    ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES public.clusters(id),",
        "ALTER TABLE public.products\n    ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ACTIVE',\n    ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES public.clusters(id),"
    )
    core_file.write_text(core_content, encoding="utf-8")

# 2. Update 20260818100001_consolidated_indexes.sql
idx_file = mig_dir / "20260818100001_consolidated_indexes.sql"
idx_content = """-- ====================================================================
-- Jayeon OS: Consolidated Indexes Migration
-- File: 20260818100001_consolidated_indexes.sql
-- Domain: Foreign Key B-Trees, Lookup Paths, Composite Performance Indexes
-- ====================================================================

-- 1. Foreign Key Performance Indexes (from 43.0, 41.0)
CREATE INDEX IF NOT EXISTS idx_farmers_cluster_id ON public.farmers(cluster_id);
CREATE INDEX IF NOT EXISTS idx_products_cluster_id ON public.products(cluster_id);
CREATE INDEX IF NOT EXISTS idx_products_farmer_id ON public.products(farmer_id);
CREATE INDEX IF NOT EXISTS idx_orders_cluster_id ON public.orders(cluster_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON public.orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items(product_id);

-- 2. Dispute & Human Review Indexes (from 36.0, 37.0)
CREATE INDEX IF NOT EXISTS idx_scan_reviews_scan_id ON public.scan_reviews(scan_id);
CREATE INDEX IF NOT EXISTS idx_scan_reviews_reviewer ON public.scan_reviews(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_order_id ON public.disputes(order_id);
CREATE INDEX IF NOT EXISTS idx_disputes_farmer_id ON public.disputes(farmer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_buyer_id ON public.disputes(buyer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_status ON public.disputes(status);

-- 3. Farm Plot & Family Member Indexes (from 51.0, 55.0)
ALTER TABLE public.family_members ADD COLUMN IF NOT EXISTS user_id UUID;
CREATE INDEX IF NOT EXISTS idx_farm_plots_farmer_id ON public.farm_plots(farmer_id);
CREATE INDEX IF NOT EXISTS idx_family_members_farmer_id ON public.family_members(farmer_id);
CREATE INDEX IF NOT EXISTS idx_family_members_user_id ON public.family_members(user_id);

-- 4. Rate Limiting & Webhook Idempotency Indexes (from 15.0, 15.1)
ALTER TABLE public.rate_limits ADD COLUMN IF NOT EXISTS ip TEXT;
ALTER TABLE public.rate_limits ADD COLUMN IF NOT EXISTS endpoint TEXT;
CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_endpoint ON public.rate_limits(ip, endpoint);
CREATE INDEX IF NOT EXISTS idx_processed_webhooks_event ON public.processed_webhooks(event_id);
CREATE INDEX IF NOT EXISTS idx_checkout_idempotency_created ON public.checkout_idempotency(created_at);

-- 5. Product Quality & Lifecycle Queries (from 12.0, 16.0)
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_products_status_active ON public.products(status) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_products_is_active ON public.products(is_active) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_arbiter_decisions_farmer_created ON public.arbiter_decisions(farmer_id, created_at DESC);
"""
idx_file.write_text(idx_content, encoding="utf-8")

# Synchronize to apps/os-gateway/supabase/migrations
for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("Added products status column and synchronized!")
