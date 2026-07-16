-- 🛡️ Phase 1B: Atomic Session Consumption
-- Replaces unsafe SELECT -> check -> UPDATE flow to prevent replay race conditions.

CREATE OR REPLACE FUNCTION consume_scan_session(p_session_token TEXT)
RETURNS JSONB AS $$
DECLARE
    v_session RECORD;
BEGIN
    UPDATE scan_sessions
    SET is_used = true
    WHERE session_token = p_session_token
      AND is_used = false
      AND expires_at > NOW()
    RETURNING * INTO v_session;

    IF FOUND THEN
        RETURN jsonb_build_object('success', true, 'session', row_to_json(v_session));
    ELSE
        -- Check why it failed
        SELECT * FROM scan_sessions WHERE session_token = p_session_token INTO v_session;
        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND');
        ELSIF v_session.expires_at <= NOW() THEN
            RETURN jsonb_build_object('success', false, 'error', 'EXPIRED');
        ELSIF v_session.is_used THEN
            RETURN jsonb_build_object('success', false, 'error', 'ALREADY_USED');
        ELSE
            -- This could happen if expires_at is null or other weird state
            RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE');
        END IF;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
