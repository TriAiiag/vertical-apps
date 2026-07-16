-- Jayeone OS: Checkout Idempotency (v22.0)
-- Prevents double-charging and double-reserving inventory on network retries.

CREATE TABLE IF NOT EXISTS checkout_idempotency (
    key TEXT PRIMARY KEY,
    response_body JSONB NOT NULL,
    status_code INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Index for cleanup (TTL simulation)
CREATE INDEX IF NOT EXISTS idx_checkout_idempotency_created_at ON checkout_idempotency(created_at);

-- Cleanup function to remove old keys (e.g., older than 24 hours)
CREATE OR REPLACE FUNCTION cleanup_idempotency_keys()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
    DELETE FROM checkout_idempotency WHERE created_at < now() - interval '24 hours';
END;
$$;
