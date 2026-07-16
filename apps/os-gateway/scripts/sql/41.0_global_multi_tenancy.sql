-- Jayeone OS: Global Multi-Tenancy & Cluster Isolation (v41.0)
-- 
-- This migration transforms the single-cluster prototype into a multi-tenant
-- platform capable of supporting independent regional operations globally.

-- 1. Create Clusters Table (The Tenant Registry)
CREATE TABLE IF NOT EXISTS clusters (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    country_code    VARCHAR(2) NOT NULL, -- ISO 3166-1 (e.g., 'IN', 'KE')
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'INR', -- ISO 4217 (e.g., 'INR', 'KES')
    timezone        TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    language_tier   TEXT NOT NULL DEFAULT 'en', -- Primary language for the cluster
    payment_provider TEXT NOT NULL DEFAULT 'razorpay', -- 'razorpay', 'mpesa', 'stripe'
    is_active       BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create Cluster Members Table (Links Farmers/Profiles to Clusters)
CREATE TABLE IF NOT EXISTS cluster_members (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cluster_id      UUID REFERENCES clusters(id) ON DELETE CASCADE,
    phone           TEXT NOT NULL, -- Match by phone number for easy onboarding
    role            TEXT DEFAULT 'member', -- 'member', 'lead', 'coordinator'
    joined_at       TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(cluster_id, phone)
);

-- 3. Add cluster_id to Core Entities for Data Isolation
-- This allows Row-Level Security (RLS) to keep cluster data separate.

ALTER TABLE farmers       ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES clusters(id);
ALTER TABLE products      ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES clusters(id);
ALTER TABLE orders        ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES clusters(id);
ALTER TABLE arbiter_decisions ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES clusters(id);
ALTER TABLE disputes      ADD COLUMN IF NOT EXISTS cluster_id UUID REFERENCES clusters(id);

-- 4. Initialize Default Narpala Cluster (for backward compatibility)
INSERT INTO clusters (id, name, country_code, currency_code, timezone, language_tier, payment_provider, is_active)
VALUES (
    '550e8400-e29b-41d4-a716-446655440000', -- Canonical ID for Narpala
    'Narpala Cluster',
    'IN',
    'INR',
    'Asia/Kolkata',
    'te', -- Telugu
    'razorpay',
    TRUE
) ON CONFLICT (id) DO NOTHING;

-- 5. Backfill Existing Data (Assign to Narpala)
UPDATE farmers SET cluster_id = '550e8400-e29b-41d4-a716-446655440000' WHERE cluster_id IS NULL;
UPDATE products SET cluster_id = '550e8400-e29b-41d4-a716-446655440000' WHERE cluster_id IS NULL;
UPDATE orders SET cluster_id = '550e8400-e29b-41d4-a716-446655440000' WHERE cluster_id IS NULL;
UPDATE arbiter_decisions SET cluster_id = '550e8400-e29b-41d4-a716-446655440000' WHERE cluster_id IS NULL;
UPDATE disputes SET cluster_id = '550e8400-e29b-41d4-a716-446655440000' WHERE cluster_id IS NULL;

-- 6. Indices for Performance
CREATE INDEX IF NOT EXISTS idx_farmers_cluster_id ON farmers(cluster_id);
CREATE INDEX IF NOT EXISTS idx_products_cluster_id ON products(cluster_id);
CREATE INDEX IF NOT EXISTS idx_orders_cluster_id ON orders(cluster_id);

COMMENT ON TABLE clusters IS 'Registry of regional clusters (tenants) globally.';
COMMENT ON TABLE cluster_members IS 'Association between users (via phone) and clusters.';
