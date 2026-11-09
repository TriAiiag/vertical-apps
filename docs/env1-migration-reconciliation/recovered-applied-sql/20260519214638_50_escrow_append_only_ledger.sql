-- RECOVERED: applied SQL for remote-ledger entry 20260519214638 (ledger name: 50_escrow_append_only_ledger)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Jayeone OS: Escrow & Append-Only Financial Ledger (v50.0)
-- 1. Create the immutable ledger table
CREATE TABLE IF NOT EXISTS wallet_ledgers (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    farmer_id UUID REFERENCES public.farmers(id) NOT NULL,
    order_id UUID REFERENCES public.orders(id),
    amount NUMERIC NOT NULL,
    transaction_type TEXT NOT NULL CHECK (
        transaction_type IN (
            'ESCROW_HOLD',       -- Funds locked upon order placement
            'ESCROW_RELEASE',    -- Funds released after 48-hour quality window
            'ESCROW_REFUND',     -- Funds returned to customer due to dispute
            'DIRECT_PAYOUT',     -- Immediate payment without hold
            'FARMER_TIP_CREDIT'  -- Extra tip given to farmer
        )
    ),
    razorpay_transfer_id TEXT, -- Native Razorpay Route transfer reference
    razorpay_reversal_id TEXT, -- Native Razorpay Route refund/reversal reference
    scheduled_release_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Create index for fast lookups by farmer and order
CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_farmer ON wallet_ledgers(farmer_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_order ON wallet_ledgers(order_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledgers_scheduled ON wallet_ledgers(scheduled_release_at);

-- 3. Enable RLS on the ledger table
ALTER TABLE wallet_ledgers ENABLE ROW LEVEL SECURITY;

-- 4. Create read-only RLS policy for farmers
CREATE POLICY read_own_ledger ON wallet_ledgers
    FOR SELECT
    USING (
        auth.uid() IN (
            SELECT user_id FROM public.farmers WHERE id = wallet_ledgers.farmer_id
        )
    );

-- 5. Create trigger to enforce strict immutability (No UPDATEs, no DELETEs)
CREATE OR REPLACE FUNCTION protect_wallet_ledgers()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Immutable Ledger Error: wallet_ledgers table is strictly append-only. Updates and deletions are forbidden for audit safety.';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_wallet_ledgers_immutable
BEFORE UPDATE OR DELETE ON wallet_ledgers
FOR EACH ROW
EXECUTE FUNCTION protect_wallet_ledgers();

-- 6. Add comment explaining ledger design
COMMENT ON TABLE wallet_ledgers IS 
  'Double-entry audit ledger for farmer payouts. Highly secure, strictly append-only, and linked directly to Razorpay Route transfers.';
