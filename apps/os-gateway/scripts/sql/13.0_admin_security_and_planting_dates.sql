-- Jayeone OS: Final Security & Onboarding Migration
-- Batch 3 Implementation

-- 1. SECURITY: Lock down orders table
-- Prevents the 'sessionStorage bypass' from ever allowing actual DB changes.
-- All status updates must now flow through /api/admin/orders/[id]/status (Service Role).
REVOKE UPDATE ON orders FROM anon, authenticated;
GRANT UPDATE ON orders TO service_role;

REVOKE UPDATE ON weekly_orders FROM anon, authenticated;
GRANT UPDATE ON weekly_orders TO service_role;

-- 2. ONBOARDING: Enrichment
-- Support for storing multiple crop planting dates (JSONB)
ALTER TABLE farmers ADD COLUMN IF NOT EXISTS crop_planting_dates JSONB;

-- 3. AUDIT: Complete trace for disease detections
-- Supporting PostGIS DECIMAL for exact coordinate mapping (ISRO correlation)
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS lat DECIMAL(9,6);
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS lng DECIMAL(9,6);
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS image_urls TEXT[] DEFAULT '{}';
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS video_url TEXT;

-- 4. ARBITER: Accountability & Forensic Audit
-- Stores exactly which model saw the image and what it said originally.
ALTER TABLE arbiter_decisions ADD COLUMN IF NOT EXISTS vision_model_used TEXT;
ALTER TABLE arbiter_decisions ADD COLUMN IF NOT EXISTS raw_vision_output JSONB;
ALTER TABLE arbiter_decisions ADD COLUMN IF NOT EXISTS safety_override_fired BOOLEAN DEFAULT false;
ALTER TABLE arbiter_decisions ADD COLUMN IF NOT EXISTS request_ip TEXT;

-- 5. TELEMETRY: Ensure products table has Batch 1 columns
-- (Redundancy check for Subject URGENT instructions)
ALTER TABLE products ADD COLUMN IF NOT EXISTS purity_score INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS last_scan_at TIMESTAMPTZ;
ALTER TABLE products ADD COLUMN IF NOT EXISTS arbiter_status TEXT;
