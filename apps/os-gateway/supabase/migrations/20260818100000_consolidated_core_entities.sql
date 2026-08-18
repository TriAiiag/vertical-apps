-- ====================================================================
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
CREATE TABLE IF NOT EXISTS public.clusters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    country_code VARCHAR(2) NOT NULL,
    currency_code VARCHAR(3) NOT NULL DEFAULT 'INR',
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    language_tier TEXT NOT NULL DEFAULT 'en',
    payment_provider TEXT NOT NULL DEFAULT 'razorpay',
    is_active BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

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

-- 5. Human Review Workflow (from 36.0)
CREATE TABLE IF NOT EXISTS public.scan_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id UUID NOT NULL,
    reviewer_id UUID NOT NULL,
    decision reviewer_decision NOT NULL,
    reason_code TEXT,
    comment TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    metadata JSONB DEFAULT '{}'::jsonb
);

-- 6. Dispute Resolution (from 37.0, 40.0)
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

-- 7. Farm Plots (from 51.0)
CREATE TABLE IF NOT EXISTS public.farm_plots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id) ON DELETE CASCADE,
    nickname TEXT NOT NULL,
    gps_status TEXT DEFAULT 'pending' CHECK (gps_status IN ('pending', 'pin_only', 'traced')),
    area_acres NUMERIC(8, 2),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Customer Family Members & Dietary Profiles (from 55.0)
CREATE TABLE IF NOT EXISTS public.family_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    age INTEGER NOT NULL CHECK (age > 0 AND age < 150),
    conditions TEXT[] NOT NULL DEFAULT '{}',
    dietary TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Security & Idempotency Infrastructure (from 15.0, 15.1, 22.0)
CREATE TABLE IF NOT EXISTS public.processed_webhooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL UNIQUE,
    provider TEXT NOT NULL,
    processed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rate_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ip TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    count INT DEFAULT 1,
    window_start TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.checkout_idempotency (
    idempotency_key TEXT PRIMARY KEY,
    order_id UUID REFERENCES public.orders(id),
    response_payload JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
