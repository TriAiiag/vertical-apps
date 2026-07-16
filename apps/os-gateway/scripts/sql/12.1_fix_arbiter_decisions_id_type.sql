-- Migration: Fix farmer_id type in arbiter_decisions
-- Description: Changes farmer_id from UUID to TEXT to support string IDs like 'tenant_1_jayeone'
-- This ensures consistency across products and arbiter_decisions tables.

ALTER TABLE arbiter_decisions 
ALTER COLUMN farmer_id TYPE TEXT;
