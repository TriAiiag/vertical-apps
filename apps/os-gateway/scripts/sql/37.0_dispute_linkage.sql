-- Linkage between buyer complaints and provenance data
-- NOTE: scan_id references arbiter_decisions.id (not a scans table)

DO $$ BEGIN
    CREATE TYPE dispute_status AS ENUM (
        'pending',
        'under_investigation',
        'resolved_refunded',
        'resolved_rejected',
        'escalated'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id),
    scan_id UUID, -- references arbiter_decisions.id (no FK to avoid missing table errors)
    farmer_id UUID NOT NULL,
    buyer_id UUID NOT NULL,
    complaint_text TEXT NOT NULL,
    reason_code TEXT DEFAULT 'other',
    status dispute_status DEFAULT 'pending',
    resolution_note TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast lookup by order or farmer
CREATE INDEX IF NOT EXISTS idx_disputes_order_id ON disputes(order_id);
CREATE INDEX IF NOT EXISTS idx_disputes_farmer_id ON disputes(farmer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_buyer_id ON disputes(buyer_id);

-- Enable Row Level Security (RLS)
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;

-- 1. Read (SELECT) Policy
DROP POLICY IF EXISTS "Users can view relevant disputes" ON public.disputes;
CREATE POLICY "Users can view relevant disputes" ON public.disputes
    FOR SELECT USING (
        buyer_id = auth.uid() 
        OR farmer_id = (SELECT id FROM public.farmers WHERE phone = (SELECT phone FROM public.profiles WHERE id = auth.uid()))
        OR public.get_user_role() IN ('admin', 'reviewer')
    );

-- 2. Insert (INSERT) Policy
DROP POLICY IF EXISTS "Users can insert own disputes" ON public.disputes;
CREATE POLICY "Users can insert own disputes" ON public.disputes
    FOR INSERT WITH CHECK (
        auth.role() = 'authenticated' 
        AND buyer_id = auth.uid()
    );

-- 3. Update (UPDATE) Policy
DROP POLICY IF EXISTS "Admins and reviewers can update disputes" ON public.disputes;
CREATE POLICY "Admins and reviewers can update disputes" ON public.disputes
    FOR UPDATE USING (
        public.get_user_role() IN ('admin', 'reviewer')
    ) WITH CHECK (
        public.get_user_role() IN ('admin', 'reviewer')
    );
