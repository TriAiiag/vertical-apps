-- ============================================================================
-- r133 (issue #103): the farmer app's scan verdict feedback loop.
--
-- WHY: useFieldFeedback has POSTed /api/scouts/feedback since the app was
-- built — a route that never existed. The UI said "Thank you!" over a
-- guaranteed 404 (r132-panel-D finding S8, fake confirmation). This table
-- + the route make the loop real: every thumbs-up/down is attributed to
-- the farmer session and stored for scan-quality review.
--
-- PRIVACY: no PII — arbiter_decision_id (FK), farmer_user_id (FK-free UUID
-- attribution, matches the farmers.user_id space), a boolean, a source.
-- Writes only via the service-role route (withFarmerAuth); RLS enabled
-- with no public policies = unreachable by anon/authenticated clients.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.scout_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Panel-E r133 correction: the app's scanId is an ARBITER DECISION id
  -- (useLiveCamera -> /api/arbiter -> arbiter_decisions.id), not a
  -- scan_sessions id — the session route returns only a token. FK to the
  -- entity the client actually holds, matching the products/create +
  -- products/activate convention for scan_id.
  arbiter_decision_id UUID NOT NULL REFERENCES public.arbiter_decisions (id) ON DELETE CASCADE,
  farmer_user_id UUID,
  helpful BOOLEAN NOT NULL,
  source TEXT NOT NULL DEFAULT 'native',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One feedback row per (decision, farmer): the route upserts on this key.
CREATE UNIQUE INDEX IF NOT EXISTS uq_scout_feedback_per_decision ON public.scout_feedback (arbiter_decision_id, farmer_user_id);

CREATE INDEX IF NOT EXISTS idx_scout_feedback_created ON public.scout_feedback (created_at DESC);

ALTER TABLE public.scout_feedback ENABLE ROW LEVEL SECURITY;

-- No public policies: inserts go through the service-role route only.
