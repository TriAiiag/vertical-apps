-- 59.0 Identity Migration
-- This migration updates the wishlist and address_book tables to use customer_phone instead of session_id.
-- To ensure constraint validity and prevent orphaned data from anonymous users, we delete existing data.
-- WARNING: This uses DELETE FROM which is a destructive operation.
-- This was accepted only because this is pre-production with no real user data.
-- Future migrations MUST use non-destructive column additions and backfills.

DO $$
BEGIN
    IF (SELECT current_database()) = 'prod' THEN
        RAISE EXCEPTION 'Destructive migration prevented on prod database';
    END IF;
END $$;

DELETE FROM wishlists;
ALTER TABLE wishlists 
    DROP COLUMN IF EXISTS session_id,
    ADD COLUMN IF NOT EXISTS customer_phone TEXT NOT NULL;

DELETE FROM address_book;
ALTER TABLE address_book 
    DROP COLUMN IF EXISTS session_id,
    ADD COLUMN IF NOT EXISTS customer_phone TEXT NOT NULL;
