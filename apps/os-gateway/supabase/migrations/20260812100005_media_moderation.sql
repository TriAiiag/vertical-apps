-- 20260812100005_media_moderation.sql
-- Adds moderation fields to harvest_logs for S4-C

ALTER TABLE harvest_logs
    ADD COLUMN IF NOT EXISTS moderation_status TEXT DEFAULT 'PENDING' CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    ADD COLUMN IF NOT EXISTS moderation_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_harvest_logs_moderation_status
    ON harvest_logs (moderation_status)
    WHERE moderation_status = 'PENDING';
