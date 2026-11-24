-- ==============================================================================
-- JAYEON OS — WO-E F-01 (r242): the payout-KYC verification workflow
-- ==============================================================================
-- Gap (raised by independent review of this PR, verified):
--   20261104000000 removes the farmer self-stamp and gates money on
--   farmers.payout_kyc_status = 'VERIFIED' — but nothing in the repo could
--   ever SET that value. Default-UNVERIFIED farmers would stay held
--   forever with no auditable path out.
--
-- Design:
--   * payout_kyc_verifications — append-only audit trail: WHO decided
--     (actor), WHAT was decided (decision), WHY (evidence JSONB + notes),
--     WHEN (decided_at). Farmers can read their own decisions; only
--     service_role can write.
--   * verify_farmer_payout_kyc() — the single controlled door. Owner-run
--     (service_role key only), validates the decision vocabulary, writes
--     the audit row and flips farmers.payout_kyc_status in one
--     transaction. The audit row is mandatory: a status change without an
--     audit trail is impossible by construction.
--   * The operational procedure (who may verify, against what evidence)
--     is documented in docs/payout/payout-kyc-verification.md.
--
-- Mirrored byte-identical in apps/os-gateway/supabase/migrations/.
-- Forward-only, idempotent.
-- ==============================================================================

-- ─── 1. Append-only audit table ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payout_kyc_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES public.farmers (id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('VERIFIED', 'REJECTED', 'SUSPENDED')),
  actor TEXT NOT NULL CHECK (length(btrim(actor)) > 0),
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payout_kyc_verifications_farmer_id
ON public.payout_kyc_verifications (farmer_id);

ALTER TABLE public.payout_kyc_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role manages payout KYC verifications" ON public.payout_kyc_verifications;
CREATE POLICY "service_role manages payout KYC verifications"
ON public.payout_kyc_verifications
FOR ALL TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "farmers read own payout KYC decisions" ON public.payout_kyc_verifications;
CREATE POLICY "farmers read own payout KYC decisions"
ON public.payout_kyc_verifications
FOR SELECT TO authenticated
USING (
  farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid())
);

-- ─── 2. The controlled door ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.verify_farmer_payout_kyc(
  p_farmer_id UUID,
  p_decision TEXT,
  p_actor TEXT,
  p_evidence JSONB DEFAULT '{}'::jsonb,
  p_notes TEXT DEFAULT null
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_farmer_exists BOOLEAN;
  v_decided_at TIMESTAMPTZ := NOW();
BEGIN
  IF p_decision NOT IN ('VERIFIED', 'REJECTED', 'SUSPENDED') THEN
    RAISE EXCEPTION 'verify_farmer_payout_kyc: decision must be VERIFIED, REJECTED or SUSPENDED (got %)', p_decision;
  END IF;

  IF p_actor IS NULL OR length(btrim(p_actor)) = 0 THEN
    RAISE EXCEPTION 'verify_farmer_payout_kyc: actor identity is mandatory — every decision must be attributable';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.farmers f WHERE f.id = p_farmer_id
  ) INTO v_farmer_exists;

  IF NOT v_farmer_exists THEN
    RAISE EXCEPTION 'verify_farmer_payout_kyc: farmer % not found', p_farmer_id;
  END IF;

  -- Audit row FIRST, status flip SECOND — one transaction, so a verified
  -- status without an audit trail cannot exist.
  INSERT INTO public.payout_kyc_verifications (
    farmer_id, decision, actor, evidence, notes, decided_at
  ) VALUES (
    p_farmer_id, p_decision, btrim(p_actor), COALESCE(p_evidence, '{}'::jsonb), p_notes, v_decided_at
  );

  UPDATE public.farmers
  SET payout_kyc_status = p_decision,
      updated_at = NOW()
  WHERE id = p_farmer_id;

  RETURN jsonb_build_object(
    'farmer_id', p_farmer_id,
    'payout_kyc_status', p_decision,
    'decided_by', btrim(p_actor),
    'decided_at', v_decided_at
  );
END;
$$;

-- ─── 3. Privileges via catalog enumeration (AGENTS.md §2/§3) ────────────────
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid,
           p.proname,
           pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'verify_farmer_payout_kyc'
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated',
      r.proname, r.args
    );
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.%I(%s) TO service_role',
      r.proname, r.args
    );
  END LOOP;
END
$$;
