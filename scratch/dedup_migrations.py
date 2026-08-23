import os
import re
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

# 1. Update 20260814000005_rebac_and_storage_rls.sql
rebac_path = mig_dir / "20260814000005_rebac_and_storage_rls.sql"
rebac_content = """-- ReBAC and Storage Objects RLS Policies
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers(id);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmer reads orders" ON orders;
CREATE POLICY "Farmer reads orders" ON orders
FOR SELECT USING (
    auth.uid() = farmer_id OR
    auth.uid() IN (
        SELECT farmer_id FROM public.family_members WHERE phone_number = auth.jwt()->>'phone'
    )
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Users access own uploads" ON storage.objects;
        CREATE POLICY "Users access own uploads" ON storage.objects
        FOR ALL USING (bucket_id = 'public-uploads' OR auth.uid()::text = (storage.foldername(name))[1]);
    END IF;
END $$;
"""
rebac_path.write_text(rebac_content, encoding="utf-8")

# 2. Update 20260818100000_consolidated_core_entities.sql
# Remove duplicate CREATE TABLE for clusters, scan_reviews, farm_plots, family_members, rate_limits, checkout_idempotency
core_path = mig_dir / "20260818100000_consolidated_core_entities.sql"
core_content = """-- ====================================================================
-- Jayeon OS: Consolidated Core Entities Migration
-- File: 20260818100000_consolidated_core_entities.sql
-- Domain: Base Tables, Types, Columns, Seed Registry
-- ====================================================================

-- 1. Custom Types & Enums
DO $$ BEGIN
    CREATE TYPE listing_safety_state AS ENUM ('SAFE', 'MONITOR', 'UNSAFE', 'PENDING_REVIEW');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE reviewer_decision AS ENUM ('approve', 'reject', 're_scan_requested', 'sla_breached');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE dispute_status AS ENUM ('pending', 'under_investigation', 'resolved_refunded', 'resolved_rejected', 'escalated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Regional Clusters & Multi-Tenancy (from 41.0)
CREATE TABLE IF NOT EXISTS public.cluster_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cluster_id UUID REFERENCES public.clusters(id) ON DELETE CASCADE,
    phone TEXT NOT NULL,
    role TEXT DEFAULT 'member',
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(cluster_id, phone)
);

-- Seed Canonical Narpala Cluster
INSERT INTO public.clusters (id, name, country_code, currency_code, timezone, language_tier, payment_provider, is_active)
VALUES (
    '550e8400-e29b-41d4-a716-446655440000',
    'Narpala Cluster',
    'IN',
    'INR',
    'Asia/Kolkata',
    'te',
    'razorpay',
    TRUE
) ON CONFLICT (id) DO NOTHING;

-- 3. Core Table Column Enrichments (from 12.0, 16.0, 41.0, 42.0)
ALTER TABLE public.farmers
    ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES public.clusters(id),
    ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS primary_crop TEXT,
    ADD COLUMN IF NOT EXISTS crops TEXT[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS plot_boundary JSONB,
    ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES public.clusters(id),
    ADD COLUMN IF NOT EXISTS market_grade TEXT DEFAULT 'B',
    ADD COLUMN IF NOT EXISTS trust_score INTEGER DEFAULT 80,
    ADD COLUMN IF NOT EXISTS last_scan_id UUID,
    ADD COLUMN IF NOT EXISTS unit_type TEXT DEFAULT 'kg',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES public.clusters(id),
    ADD COLUMN IF NOT EXISTS delivery_notes TEXT,
    ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cod',
    ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS tcs_tax_in_paise INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.arbiter_decisions
    ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES public.clusters(id),
    ADD COLUMN IF NOT EXISTS location_lat NUMERIC(10, 7),
    ADD COLUMN IF NOT EXISTS location_lng NUMERIC(10, 7),
    ADD COLUMN IF NOT EXISTS review_status TEXT DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS reviewer_id UUID,
    ADD COLUMN IF NOT EXISTS reviewer_comment TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- 4. Market Readiness Rules Table (from 35.0)
CREATE TABLE IF NOT EXISTS public.listing_readiness_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_name TEXT NOT NULL UNIQUE,
    min_confidence NUMERIC(5, 2) NOT NULL,
    max_affected_area_pct NUMERIC(5, 2) NOT NULL,
    requires_gps_verified BOOLEAN DEFAULT TRUE,
    requires_live_capture BOOLEAN DEFAULT TRUE,
    target_state listing_safety_state NOT NULL,
    priority INT DEFAULT 100,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.listing_readiness_rules (rule_name, min_confidence, max_affected_area_pct, target_state, priority) 
VALUES
    ('GOLD_STANDARD', 92.0, 5.0, 'SAFE', 10),
    ('MARKET_READY', 85.0, 10.0, 'SAFE', 20),
    ('SUSPICIOUS_HIGH_AFFECTED', 0.0, 40.0, 'UNSAFE', 30),
    ('LOW_CONFIDENCE_GATE', 0.0, 100.0, 'PENDING_REVIEW', 40)
ON CONFLICT (rule_name) DO NOTHING;

-- 5. Dispute Resolution (from 37.0, 40.0)
CREATE TABLE IF NOT EXISTS public.disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id),
    scan_id UUID,
    farmer_id UUID NOT NULL,
    buyer_id UUID NOT NULL,
    cluster_id UUID REFERENCES public.clusters(id),
    complaint_text TEXT NOT NULL,
    reason_code TEXT DEFAULT 'other',
    status dispute_status DEFAULT 'pending',
    resolution_note TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Webhook Processing Infrastructure (from 15.0)
CREATE TABLE IF NOT EXISTS public.processed_webhooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL UNIQUE,
    provider TEXT NOT NULL,
    processed_at TIMESTAMPTZ DEFAULT NOW()
);
"""
core_path.write_text(core_content, encoding="utf-8")

# 3. Update 20260818100002_consolidated_financial_ledgers.sql
# Remove duplicate CREATE TABLE for platform_expenses
fin_path = mig_dir / "20260818100002_consolidated_financial_ledgers.sql"
fin_content = """-- ====================================================================
-- Jayeon OS: Consolidated Financial Ledgers Migration
-- File: 20260818100002_consolidated_financial_ledgers.sql
-- Domain: Wallets, Payouts, Expenses, COD Tracking, Escrow Refunds, Coupons
-- ====================================================================

-- 1. Farmer Payout KYC & Accounting (from 47.0)
ALTER TABLE public.farmers
    ADD COLUMN IF NOT EXISTS payout_upi_id TEXT NULL,
    ADD COLUMN IF NOT EXISTS bank_account_number TEXT NULL,
    ADD COLUMN IF NOT EXISTS bank_ifsc_code TEXT NULL,
    ADD COLUMN IF NOT EXISTS payout_kyc_status TEXT DEFAULT 'UNVERIFIED';

-- 2. Farm Operating Expenses (from 47.0)
CREATE TABLE IF NOT EXISTS public.farm_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id) ON DELETE CASCADE,
    expense_type TEXT NOT NULL CHECK (expense_type IN ('LABOR', 'VEHICLE_TRANSPORT', 'INPUT_BUY', 'OTHER')),
    amount BIGINT NOT NULL CHECK (amount > 0),
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farm_expenses_farmer ON public.farm_expenses(farmer_id);

-- 3. Discount Codes & Usage Tracking (from 58.0)
CREATE TABLE IF NOT EXISTS public.discount_codes (
    code TEXT PRIMARY KEY,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
    discount_value NUMERIC(10,2) NOT NULL CHECK (discount_value >= 0),
    min_order_value NUMERIC(10,2) DEFAULT 0 CHECK (min_order_value >= 0),
    max_uses INTEGER,
    current_uses INTEGER DEFAULT 0,
    expires_at TIMESTAMPTZ,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.discount_code_uses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT REFERENCES public.discount_codes(code),
    order_id UUID NOT NULL,
    customer_phone TEXT NOT NULL,
    used_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discount_code_uses_order ON public.discount_code_uses(order_id);
CREATE INDEX IF NOT EXISTS idx_discount_code_uses_phone ON public.discount_code_uses(customer_phone);

-- 4. Escrow Refund Queue Support (from 62.0)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'escrow_ledger') THEN
        ALTER TABLE public.escrow_ledger
            ADD COLUMN IF NOT EXISTS retry_count INT NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS error_log TEXT,
            ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

        CREATE INDEX IF NOT EXISTS idx_escrow_refund_queue
            ON public.escrow_ledger (status, type, updated_at)
            WHERE type = 'ESCROW_REFUND';
    END IF;
END $$;
"""
fin_path.write_text(fin_content, encoding="utf-8")

# 4. Update 20260818100006_consolidated_search_and_vault.sql
# Remove duplicate CREATE TABLE for knowledge_vault
vault_path = mig_dir / "20260818100006_consolidated_search_and_vault.sql"
vault_content = """-- ====================================================================
-- Jayeon OS: Consolidated Search and Vault Migration
-- File: 20260818100006_consolidated_search_and_vault.sql
-- Domain: PostGIS Spatial Queries, Fulltext Search, Vector Knowledge Vault
-- ====================================================================

-- 1. Enable Extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. PostGIS Spatial Cache for Rural Clusters (from 45.0)
CREATE TABLE IF NOT EXISTS public.geo_cache (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lat NUMERIC(10, 7) NOT NULL,
    lng NUMERIC(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    crop TEXT,
    confidence NUMERIC(5, 2) DEFAULT 0.90,
    cached_data JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure geom column populated
UPDATE public.geo_cache
SET geom = ST_SetSRID(ST_MakePoint(lng::double precision, lat::double precision), 4326)
WHERE geom IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_geocache_geom ON public.geo_cache USING GIST(geom);

-- 3. Dynamic Drop Cleanup for Search Functions
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public'
          AND p.proname IN ('find_nearby_cache', 'match_knowledge', 'check_kb_scale')
    ) LOOP
        EXECUTE format('DROP FUNCTION IF EXISTS public.%I(%s) CASCADE;', r.proname, r.args);
    END LOOP;
END $$;

-- 4. PostGIS Nearby Cache RPC (from 45.0)
CREATE OR REPLACE FUNCTION public.find_nearby_cache(
    p_lat NUMERIC,
    p_lng NUMERIC,
    p_radius_km NUMERIC DEFAULT 5.0
)
RETURNS SETOF public.geo_cache
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT * FROM public.geo_cache
    WHERE ST_DWithin(
        geom::geography,
        ST_SetSRID(ST_MakePoint(p_lng::double precision, p_lat::double precision), 4326)::geography,
        (p_radius_km * 1000)::double precision
    )
    AND confidence >= 0.88
    AND created_at > NOW() - INTERVAL '72 hours'
    ORDER BY ST_Distance(
        geom::geography,
        ST_SetSRID(ST_MakePoint(p_lng::double precision, p_lat::double precision), 4326)::geography
    )
    LIMIT 1;
$$;

-- 5. Intelligence Vault Partitioned (from 46.0)
CREATE TABLE IF NOT EXISTS public.intelligence_vault_partitioned (
    id UUID DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id),
    prompt TEXT,
    response TEXT,
    embedding vector(768),
    fts_vector tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(prompt,''))) STORED,
    tier TEXT,
    gold_label BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE IF NOT EXISTS public.iv_2026_06 PARTITION OF public.intelligence_vault_partitioned FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');
CREATE TABLE IF NOT EXISTS public.iv_2026_07 PARTITION OF public.intelligence_vault_partitioned FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE IF NOT EXISTS public.iv_2026_08 PARTITION OF public.intelligence_vault_partitioned FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');

CREATE INDEX IF NOT EXISTS idx_iv_part_fts ON public.intelligence_vault_partitioned USING GIN (fts_vector);
CREATE INDEX IF NOT EXISTS idx_iv_part_pipeline ON public.intelligence_vault_partitioned (gold_label, tier, created_at DESC);

-- 6. Knowledge Vault Match RPC
CREATE OR REPLACE FUNCTION public.match_knowledge(
    query_embedding vector(768),
    match_threshold NUMERIC DEFAULT 0.70,
    match_count INTEGER DEFAULT 5
)
RETURNS TABLE (
    id UUID,
    title TEXT,
    category TEXT,
    content TEXT,
    similarity NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        id,
        title,
        category,
        content,
        (1 - (knowledge_vault.embedding <=> query_embedding))::numeric AS similarity
    FROM public.knowledge_vault
    WHERE (1 - (knowledge_vault.embedding <=> query_embedding)) >= match_threshold
    ORDER BY similarity DESC
    LIMIT match_count;
$$;

-- 7. Privilege Revocations
REVOKE EXECUTE ON FUNCTION public.find_nearby_cache FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.match_knowledge FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_nearby_cache TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.match_knowledge TO authenticated, service_role;
"""
vault_path.write_text(vault_content, encoding="utf-8")

# 5. Sync to apps/os-gateway/supabase/migrations
for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("All migrations consolidated and synchronized!")
