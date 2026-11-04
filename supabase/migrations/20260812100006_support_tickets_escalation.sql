-- 20260812100006_support_tickets_escalation.sql
-- Creates support tickets table and adds an auto-escalation trigger/cron for S4-D

CREATE TABLE IF NOT EXISTS support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES customers(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')),
    priority TEXT DEFAULT 'LOW' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;

-- r241 repair: guard for re-runs (idempotency — policy names exist after first apply)
DROP POLICY IF EXISTS "Customers view own tickets" ON support_tickets;
CREATE POLICY "Customers view own tickets"
ON support_tickets FOR SELECT
USING (auth.uid() = customer_id);

DROP POLICY IF EXISTS "Customers create tickets" ON support_tickets;
CREATE POLICY "Customers create tickets"
ON support_tickets FOR INSERT
WITH CHECK (auth.uid() = customer_id);

-- Escalate tickets older than 24h
CREATE OR REPLACE FUNCTION escalate_stale_tickets()
RETURNS void AS $$
BEGIN
    UPDATE support_tickets
    SET priority = 'HIGH',
        updated_at = NOW()
    WHERE status IN ('OPEN', 'IN_PROGRESS')
      AND priority IN ('LOW', 'MEDIUM')
      AND created_at < NOW() - INTERVAL '24 hours';
END;
$$ LANGUAGE plpgsql;

-- Normally we would use pg_cron here if available:
-- SELECT cron.schedule('escalate_tickets', '0 * * * *', 'SELECT escalate_stale_tickets()');
