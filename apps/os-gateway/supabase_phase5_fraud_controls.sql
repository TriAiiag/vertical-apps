-- ==============================================================================
-- TRIAIIAG JAYEONE OS - PHASE 5: VERIFICATION INTEGRITY & FRAUD CONTROLS
-- ==============================================================================

-- 1. Add Fraud Detection & Human Review Columns to Arbiter Decisions
ALTER TABLE arbiter_decisions 
ADD COLUMN IF NOT EXISTS fraud_details TEXT,
ADD COLUMN IF NOT EXISTS is_live_capture BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS review_status TEXT DEFAULT 'PENDING',
ADD COLUMN IF NOT EXISTS reviewer_notes TEXT;

-- 2. Add GPS Registration to Farmers (if missing)
ALTER TABLE farmers
ADD COLUMN IF NOT EXISTS lat DECIMAL(9,6),
ADD COLUMN IF NOT EXISTS lng DECIMAL(9,6);

-- 3. Index for Fraud Analysis
CREATE INDEX IF NOT EXISTS idx_arbiter_fraud ON arbiter_decisions (fraud_details) WHERE fraud_details IS NOT NULL;
