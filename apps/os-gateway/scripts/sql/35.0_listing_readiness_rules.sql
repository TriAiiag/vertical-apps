-- Jayeone OS: Listing Readiness Rules (v35.0)
-- Deterministic rules for market gating

DO $$ BEGIN
    CREATE TYPE listing_safety_state AS ENUM ('SAFE', 'MONITOR', 'UNSAFE', 'PENDING_REVIEW');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS listing_readiness_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_name TEXT NOT NULL UNIQUE,
    min_confidence FLOAT NOT NULL,
    max_affected_area_pct FLOAT NOT NULL,
    requires_gps_verified BOOLEAN DEFAULT TRUE,
    requires_live_capture BOOLEAN DEFAULT TRUE,
    target_state listing_safety_state NOT NULL,
    priority INT DEFAULT 100,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed basic rules
INSERT INTO listing_readiness_rules (rule_name, min_confidence, max_affected_area_pct, target_state, priority) 
VALUES
('GOLD_STANDARD', 92.0, 5.0, 'SAFE', 10),
('MARKET_READY', 85.0, 10.0, 'SAFE', 20),
('SUSPICIOUS_HIGH_AFFECTED', 0.0, 40.0, 'UNSAFE', 30),
('LOW_CONFIDENCE_GATE', 0.0, 100.0, 'PENDING_REVIEW', 40)
ON CONFLICT (rule_name) DO NOTHING;

-- Function to evaluate readiness
CREATE OR REPLACE FUNCTION evaluate_listing_readiness(
    p_confidence FLOAT,
    p_affected_area_pct FLOAT,
    p_gps_verified BOOLEAN,
    p_live_capture BOOLEAN
) RETURNS listing_safety_state AS $$
DECLARE
    v_state listing_safety_state;
BEGIN
    -- Check for hard blocks first
    IF NOT p_gps_verified OR NOT p_live_capture THEN
        RETURN 'UNSAFE';
    END IF;

    SELECT target_state INTO v_state
    FROM listing_readiness_rules
    WHERE p_confidence >= min_confidence 
      AND p_affected_area_pct <= max_affected_area_pct
    ORDER BY priority ASC
    LIMIT 1;

    RETURN COALESCE(v_state, 'PENDING_REVIEW');
END;
$$ LANGUAGE plpgsql;
