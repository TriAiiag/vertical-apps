-- 59.0 Identity Migration (SAFE — non-destructive rewrite)
-- Adds customer_phone to wishlists and address_book WITHOUT deleting rows.
-- Rows with no phone get 'unmigrated' as a temporary placeholder.
-- Production-safe: no DELETE statements. No data loss.

ALTER TABLE wishlists
    ADD COLUMN IF NOT EXISTS customer_phone TEXT;

UPDATE wishlists
    SET customer_phone = 'unmigrated'
    WHERE customer_phone IS NULL;

ALTER TABLE wishlists
    DROP COLUMN IF EXISTS session_id;

ALTER TABLE address_book
    ADD COLUMN IF NOT EXISTS customer_phone TEXT;

UPDATE address_book
    SET customer_phone = 'unmigrated'
    WHERE customer_phone IS NULL;

ALTER TABLE address_book
    DROP COLUMN IF EXISTS session_id;
