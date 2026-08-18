-- 20260812100004_payout_upi_cooling.sql
-- S4-A: Payout UPI 24-hour Cooling Period
-- Prevents an attacker who gains temporary account access from
-- immediately diverting payouts to a foreign UPI ID.
--
-- Flow:
--   1. Farmer calls POST /api/farmer/payout-setup with new UPI ID
--   2. Route writes to payout_upi_pending + sets payout_upi_change_requested_at
--   3. After 24h, cron job or DB trigger promotes pending → active
--   4. WhatsApp alert sent to farmer on both request + activation

ALTER TABLE farmers
    ADD COLUMN IF NOT EXISTS payout_upi_pending TEXT,
    ADD COLUMN IF NOT EXISTS payout_upi_change_requested_at TIMESTAMPTZ;

-- Index to allow efficient cron query ("find all farmers with pending changes older than 24h")
CREATE INDEX IF NOT EXISTS idx_farmers_payout_upi_pending
    ON farmers (payout_upi_change_requested_at)
    WHERE payout_upi_pending IS NOT NULL;

COMMENT ON COLUMN farmers.payout_upi_pending IS
    'Staged UPI VPA awaiting 24h cooling period before activation';
COMMENT ON COLUMN farmers.payout_upi_change_requested_at IS
    'Timestamp when the pending UPI change was submitted. Activation fires after +24h.';
