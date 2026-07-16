-- 36.0_reviewer_workflow.sql
-- Implements state model for human review fallback
-- NOTE: scan_id references arbiter_decisions.id (not a scans table)

DO $$ BEGIN
    CREATE TYPE reviewer_decision AS ENUM (
        'approve',
        'reject',
        're_scan_requested',
        'sla_breached'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS scan_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id UUID NOT NULL, -- references arbiter_decisions.id
    reviewer_id UUID NOT NULL, -- Admin user ID
    decision reviewer_decision NOT NULL,
    reason_code TEXT,
    comment TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    metadata JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_scan_reviews_scan_id ON scan_reviews(scan_id);

-- Add review_status to arbiter_decisions so the review portal can query it
ALTER TABLE arbiter_decisions
    ADD COLUMN IF NOT EXISTS review_status TEXT DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS reviewer_id UUID,
    ADD COLUMN IF NOT EXISTS reviewer_comment TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- Enable Row-Level Security on scan_reviews
ALTER TABLE public.scan_reviews ENABLE ROW LEVEL SECURITY;

-- Admins and reviewers can do everything
DROP POLICY IF EXISTS "Admins and reviewers can manage scan reviews" ON public.scan_reviews;
CREATE POLICY "Admins and reviewers can manage scan reviews" ON public.scan_reviews
    FOR ALL USING (
        public.get_user_role() IN ('admin', 'reviewer')
    ) WITH CHECK (
        public.get_user_role() IN ('admin', 'reviewer')
    );

-- Farmers can read reviews of their own scans
DROP POLICY IF EXISTS "Farmers can read their own scan reviews" ON public.scan_reviews;
CREATE POLICY "Farmers can read their own scan reviews" ON public.scan_reviews
    FOR SELECT USING (
        scan_id IN (
            SELECT id FROM public.arbiter_decisions 
            WHERE farmer_id = auth.uid()
        )
    );
