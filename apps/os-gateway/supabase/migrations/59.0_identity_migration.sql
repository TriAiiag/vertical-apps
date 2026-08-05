-- 59.0 Identity Migration
-- This migration updates the wishlist and address_book tables to use customer_phone instead of session_id.
-- To ensure constraint validity and prevent orphaned data from anonymous users, we delete existing data.

DELETE FROM wishlists;
ALTER TABLE wishlists 
    DROP COLUMN IF EXISTS session_id,
    ADD COLUMN IF NOT EXISTS customer_phone TEXT NOT NULL;

DELETE FROM address_book;
ALTER TABLE address_book 
    DROP COLUMN IF EXISTS session_id,
    ADD COLUMN IF NOT EXISTS customer_phone TEXT NOT NULL;
