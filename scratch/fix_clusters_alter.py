import os
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

core_file = mig_dir / "20260818100000_consolidated_core_entities.sql"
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
ALTER TABLE public.clusters
    ADD COLUMN IF NOT EXISTS country_code VARCHAR(2) NOT NULL DEFAULT 'IN',
    ADD COLUMN IF NOT EXISTS currency_code VARCHAR(3) NOT NULL DEFAULT 'INR',
    ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    ADD COLUMN IF NOT EXISTS language_tier TEXT NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS payment_provider TEXT NOT NULL DEFAULT 'razorpay';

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
core_file.write_text(core_content, encoding="utf-8")

# Synchronize to apps/os-gateway/supabase/migrations
for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("Updated clusters column alter and synchronized!")
