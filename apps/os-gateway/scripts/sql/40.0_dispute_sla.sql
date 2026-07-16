-- Jayeone OS: Dispute SLA Escalation (v40.0)
-- Adds SLA tracking columns and auto-escalation logic.
--
-- NOTE: GENERATED ALWAYS AS cannot be used here because TIMESTAMPTZ + INTERVAL
-- is classified as STABLE (not IMMUTABLE) by PostgreSQL due to timezone resolution.
-- The SLA deadline is instead computed inline in the escalation function.

ALTER TABLE disputes
    ADD COLUMN IF NOT EXISTS sla_escalated    BOOLEAN     DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS sla_escalated_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION escalate_sla_breached_disputes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    UPDATE disputes
    SET status           = 'escalated',
        sla_escalated    = TRUE,
        sla_escalated_at = NOW()
    -- Compute the 48-hour SLA deadline inline: IMMUTABLE path.
    WHERE status        = 'pending'
      AND created_at + INTERVAL '48 hours' < NOW()
      AND sla_escalated = FALSE;
END;
$$;

COMMENT ON FUNCTION escalate_sla_breached_disputes() IS
  'Called by cron every hour. Escalates disputes unresolved after 48h (SLA deadline).';
