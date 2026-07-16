-- 🛡️ Phase 1C: Idempotent Trust Persistence
-- Adds a JSONB column to store the full trust-enriched response for exact replay on retries.

ALTER TABLE arbiter_decisions 
ADD COLUMN IF NOT EXISTS full_response JSONB;

COMMENT ON COLUMN arbiter_decisions.full_response IS 'Stores the full trust-enriched response returned to the client for idempotency replay.';
