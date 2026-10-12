-- ============================================================================
-- r133 (issue #103): the farmer app's scan verdict feedback loop.
--
-- WHY: useFieldFeedback has POSTed /api/scouts/feedback since the app was
-- built — a route that never existed. The UI said "Thank you!" over a
-- guaranteed 404 (r132-panel-D finding S8, fake confirmation). This table
-- + the route make the loop real: every thumbs-up/down is attributed to
-- the farmer session and stored for scan-quality review.
--
-- PRIVACY: no PII — scan_session_id (FK), farmer_user_id (FK-free UUID
-- attribution, matches the farmers.user_id space), a boolean, a source.
-- Writes only via the service-role route (withFarmerAuth); RLS enabled
-- with no public policies = unreachable by anon/authenticated clients.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.scout_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_session_id UUID NOT NULL REFERENCES public.scan_sessions (id) ON DELETE CASCADE,
  farmer_user_id UUID,
  helpful BOOLEAN NOT NULL,
  source TEXT NOT NULL DEFAULT 'native',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One feedback row per (scan, farmer): a re-tap updates, never duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS uq_scout_feedback_per_scan ON public.scout_feedback (scan_session_id, farmer_user_id);

CREATE INDEX IF NOT EXISTS idx_scout_feedback_created ON public.scout_feedback (created_at DESC);

ALTER TABLE public.scout_feedback ENABLE ROW LEVEL SECURITY;

-- No public policies: inserts go through the service-role route only.
