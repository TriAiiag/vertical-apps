-- 🛡️ Phase 5D: Acoustic Storytelling for Products
-- Stores the refined farmer note on the product listing for consumer trust.

ALTER TABLE products 
ADD COLUMN IF NOT EXISTS acoustic_note TEXT;

COMMENT ON COLUMN products.acoustic_note IS 'A refined, high-trust version of the farmers observation for the public marketplace.';
