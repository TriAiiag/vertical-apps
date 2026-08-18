-- Migration: 20260810000001_family_members.sql
-- Unified migration supporting both user_id (auth.users) and customer_phone associations
-- Purpose: Track family members per customer for nutrition planning and account profile.

CREATE TABLE IF NOT EXISTS family_members (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_phone        TEXT,
  name                  TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  age                   INT CHECK (age >= 0 AND age <= 150),
  conditions            TEXT[] NOT NULL DEFAULT '{}',
  health_conditions     TEXT[] NOT NULL DEFAULT '{}',
  dietary               TEXT[] NOT NULL DEFAULT '{}',
  dietary_restrictions  TEXT[] NOT NULL DEFAULT '{}',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS: Enable row-level security
ALTER TABLE family_members ENABLE ROW LEVEL SECURITY;

-- Allow users to manage their own family records via auth.uid() or linked customer phone
CREATE POLICY "family_members_user_access" ON family_members
  FOR ALL USING (
    (user_id IS NOT NULL AND auth.uid() = user_id) OR
    (customer_phone IS NOT NULL AND customer_phone = (
      SELECT phone FROM customers WHERE user_id = auth.uid() LIMIT 1
    ))
  )
  WITH CHECK (
    (user_id IS NOT NULL AND auth.uid() = user_id) OR
    (customer_phone IS NOT NULL AND customer_phone = (
      SELECT phone FROM customers WHERE user_id = auth.uid() LIMIT 1
    ))
  );

-- Indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_family_members_user ON family_members(user_id);
CREATE INDEX IF NOT EXISTS idx_family_members_phone ON family_members(customer_phone);
