-- pg_net STUB (SQL-only, test harness for WO-F14).
-- Mirrors the surface the JayeoneOS migration chain actually uses:
--   net.http_get(url := ..., headers := ..., timeout_milliseconds := ...) -> bigint
--   table net._http_response (referenced in comments/inspection queries only)
-- No network I/O occurs: outbound HTTP semantics are NOT under test here.
CREATE SCHEMA net;

CREATE TABLE net._http_response (
    id          BIGINT,
    status_code INTEGER,
    content     TEXT,
    error_msg   TEXT,
    created     TIMESTAMPTZ DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION net.http_get(
    url                   TEXT,
    headers               JSONB DEFAULT NULL,
    params                JSONB DEFAULT NULL,
    timeout_milliseconds  INTEGER DEFAULT 5000
)
RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE v_id BIGINT;
BEGIN
    SELECT COALESCE(MAX(id), 0) + 1 INTO v_id FROM net._http_response;
    RETURN v_id;
END $$;
