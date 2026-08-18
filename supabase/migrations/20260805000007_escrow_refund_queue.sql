-- Add retry tracking to escrow_ledger for async refund queue
ALTER TABLE escrow_ledger
    ADD COLUMN IF NOT EXISTS retry_count INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS error_log TEXT,
    ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

-- Index for cron worker: find pending refunds and recover stuck ones
CREATE INDEX IF NOT EXISTS idx_escrow_refund_queue
    ON escrow_ledger (status, type, updated_at)
    WHERE type = 'ESCROW_REFUND';

CREATE OR REPLACE FUNCTION claim_pending_refund()
RETURNS escrow_ledger AS $$
DECLARE
    job escrow_ledger;
BEGIN
    SELECT * INTO job FROM escrow_ledger
    WHERE type = 'ESCROW_REFUND'
      AND (status = 'PENDING' OR 
           (status = 'PROCESSING' AND updated_at < NOW() - INTERVAL '5 minutes'))
      AND retry_count < 3
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF job IS NULL THEN RETURN NULL; END IF;

    UPDATE escrow_ledger SET status = 'PROCESSING', updated_at = NOW()
    WHERE id = job.id;

    RETURN job;
END;
$$ LANGUAGE plpgsql;
