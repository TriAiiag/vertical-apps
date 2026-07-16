-- Adds reason_code column to disputes table if schema was already applied without it.
-- Safe to run multiple times.

ALTER TABLE disputes
    ADD COLUMN IF NOT EXISTS reason_code TEXT DEFAULT 'other';
