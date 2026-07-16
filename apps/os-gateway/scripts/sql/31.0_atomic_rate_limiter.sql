-- 🛡️ Phase 7: Atomic Rate Limiting
-- Converts the Read-Modify-Write rate limiter to an atomic database RPC to prevent race conditions.

CREATE OR REPLACE FUNCTION check_rate_limit(
    p_ip TEXT,
    p_endpoint TEXT,
    p_max_count INTEGER,
    p_window_ms INTEGER
) RETURNS BOOLEAN AS $$
DECLARE
    v_window_start TIMESTAMPTZ;
    v_record_id UUID;
    v_current_count INTEGER;
BEGIN
    v_window_start := NOW() - (p_window_ms * interval '1 millisecond');
    
    -- Select for update to lock the row if it exists
    SELECT id, count INTO v_record_id, v_current_count
    FROM rate_limits
    WHERE ip = p_ip AND endpoint = p_endpoint AND window_start >= v_window_start
    ORDER BY window_start DESC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;
    
    IF v_record_id IS NOT NULL THEN
        IF v_current_count >= p_max_count THEN
            RETURN TRUE; -- Rate limited
        ELSE
            UPDATE rate_limits SET count = count + 1 WHERE id = v_record_id;
            RETURN FALSE;
        END IF;
    ELSE
        -- No window exists or locked by another process (SKIP LOCKED)
        -- We try to insert. If another process inserts first, the next call will find it.
        INSERT INTO rate_limits (ip, endpoint, count, window_start)
        VALUES (p_ip, p_endpoint, 1, NOW());
        RETURN FALSE;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION refund_rate_limit(
    p_ip TEXT,
    p_endpoint TEXT
) RETURNS VOID AS $$
BEGIN
    UPDATE rate_limits 
    SET count = GREATEST(0, count - 1)
    WHERE id = (
        SELECT id 
        FROM rate_limits 
        WHERE ip = p_ip AND endpoint = p_endpoint 
        ORDER BY window_start DESC 
        LIMIT 1
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
