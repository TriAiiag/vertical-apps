-- 🛡️ Phase 5B: Whisper Acoustic Trust Storage
-- Stores the raw audio transcript from the farmer for trust storytelling and audit.

ALTER TABLE arbiter_decisions 
ADD COLUMN IF NOT EXISTS whisper_note TEXT;

COMMENT ON COLUMN arbiter_decisions.whisper_note IS 'Raw audio transcript from the farmer captured during the scan session.';
