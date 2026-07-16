-- Adds explicit trust signal columns for human reviewer inspection

ALTER TABLE arbiter_decisions
    ADD COLUMN IF NOT EXISTS is_gps_verified BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS session_token_valid BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS spectral_match_score FLOAT DEFAULT 1.0;

COMMENT ON COLUMN arbiter_decisions.is_gps_verified IS 'Whether the scan GPS matched the registered farm boundary.';
COMMENT ON COLUMN arbiter_decisions.session_token_valid IS 'Whether the hardware session token was valid and not replayed.';
COMMENT ON COLUMN arbiter_decisions.spectral_match_score IS 'Consistency score between visual and spectral sensors (0-1).';
