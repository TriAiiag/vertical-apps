-- Migration: family_members table
-- Used by: /api/family-members/* routes (to be wired in T2)
-- Purpose: Track family members per customer for nutrition planning.

CREATE TABLE IF NOT EXISTS family_members (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_phone        TEXT NOT NULL,
  name                  TEXT NOT NULL,
  age                   INT  CHECK (age >= 0 AND age <= 120),
  dietary_restrictions  TEXT[] DEFAULT '{}',
  health_conditions     TEXT[] DEFAULT '{}',
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- RLS: Each customer can only see and modify their own family
ALTER TABLE family_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "customer_own_family_read" ON family_members
  FOR SELECT USING (
    customer_phone = (
      SELECT phone FROM customers WHERE user_id = auth.uid() LIMIT 1
    )
  );

CREATE POLICY "customer_own_family_write" ON family_members
  FOR ALL USING (
    customer_phone = (
      SELECT phone FROM customers WHERE user_id = auth.uid() LIMIT 1
    )
  );

-- Index for fast lookup by phone
CREATE INDEX IF NOT EXISTS idx_family_members_phone ON family_members(customer_phone);
