-- ==============================================================================
-- TRIAIIAG JAYEONE OS - FIX BATCH 1: SIGNED SCAN SESSIONS
-- ==============================================================================

CREATE TABLE IF NOT EXISTS scan_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id TEXT NOT NULL, -- Using TEXT to match the farmer_id string used in ArbiterRequest
    session_token TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    is_used BOOLEAN DEFAULT false,
    metadata JSONB DEFAULT '{}'::jsonb
);

-- Index for fast lookup by token
CREATE INDEX IF NOT EXISTS idx_scan_sessions_token ON scan_sessions(session_token);

-- Cleanup policy: sessions older than 24 hours can be pruned (optional cron task)
