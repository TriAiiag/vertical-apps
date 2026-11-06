-- ==============================================================================
-- JAYEON OS — WO-E F-01 (r242): KYC enforcement at the queue boundary
-- ==============================================================================
-- Defect (raised by independent review of this PR, verified byte-level):
--   20261104000000 gates NEW payouts at release time (HELD_FOR_REVIEW for
--   unverified farmers), but the EXISTING queue is not covered:
--     * claim_payout_for_processing() (20260911000000) still selects
--       PENDING / stale-PROCESSING rows with no farmers.payout_kyc_status
--       check — an old PENDING payout of an unverified farmer stays
--       claimable the moment TCS processing is enabled.
--     * settle_payout_tcs() never rechecks KYC, so a revocation between
--       claim and settle still lets the money move.
--
-- Design (review required-correction list, items 1-3):
--   1. QUARANTINE existing rows: PENDING / PROCESSING payouts of
--      unverified farmers move to HELD_FOR_REVIEW once, here. Reusable as
--      quarantine_unverified_pending_payouts() so a later sweeper can call
--      it without new DDL.
--   2. CLAIM boundary: the claim RPC joins farmers and only claims rows
--      whose farmer is VERIFIED. Unverified rows are frozen (not
--      claimable, not retried) until KYC is verified or an admin decides.
--   3. SETTLE boundary: settle_payout_tcs() rechecks KYC under the
--      payout-row FOR UPDATE lock. Refusal is STRUCTURED (kyc_hold), not
--      an exception: the cron must not burn retry_count on a KYC hold.
--      The payout moves to HELD_FOR_REVIEW — the single review door.
--
--   Privileges use the catalog-driven pg_proc enumeration
--   (pg_get_function_identity_arguments) per .agents/AGENTS.md §2 — no
--   static signatures, so drifted or overloaded deployed definitions
--   cannot keep a callable overload privileged by accident.
--
-- Mirrored byte-identical in apps/os-gateway/supabase/migrations/.
-- Forward-only, idempotent.
-- ==============================================================================

-- ─── 1. Quarantine: existing unverified-queue rows -> HELD_FOR_REVIEW ────────
CREATE OR REPLACE FUNCTION public.quarantine_unverified_pending_payouts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quarantined INTEGER := 0;
BEGIN
  UPDATE public.payouts p
  SET status = 'HELD_FOR_REVIEW',
      updated_at = NOW(),
      error_message = COALESCE(
        p.error_message,
        'quarantined (WO-E r242): farmer payout KYC not VERIFIED'
      )
  WHERE p.status IN ('PENDING', 'PROCESSING')
    AND NOT EXISTS (
      SELECT 1 FROM public.farmers f
      WHERE f.id = p.farmer_id
        AND f.payout_kyc_status = 'VERIFIED'
    );

  GET DIAGNOSTICS v_quarantined = ROW_COUNT;
  RETURN v_quarantined;
END;
$$;

DO $$
BEGIN
  PERFORM public.quarantine_unverified_pending_payouts();
END
$$;

REVOKE EXECUTE ON FUNCTION public.quarantine_unverified_pending_payouts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quarantine_unverified_pending_payouts() TO service_role;

-- ─── 2. Claim boundary: KYC-verified farmers only ────────────────────────────
-- Same lease semantics as 20260911000000 (FOR UPDATE SKIP LOCKED, 5-min stale
-- reclaim, retry ceiling 3) with one added conjunct: the farmer must be
-- payout-KYC VERIFIED at claim time. Unverified PENDING rows are invisible to
-- the claim; unverified stale-PROCESSING rows are never reclaimed (they were
-- quarantined above, and any that appear later are frozen, not re-driven).
CREATE OR REPLACE FUNCTION public.claim_payout_for_processing()
RETURNS public.payouts AS $$
DECLARE
  job public.payouts;
BEGIN
  SELECT p.* INTO job
  FROM public.payouts p
  JOIN public.farmers f ON f.id = p.farmer_id
  WHERE (p.status = 'PENDING' OR
         (p.status = 'PROCESSING' AND p.updated_at < NOW() - INTERVAL '5 minutes'))
    AND p.retry_count < 3
    AND f.payout_kyc_status = 'VERIFIED'
  ORDER BY p.created_at ASC
  LIMIT 1
  FOR UPDATE OF p SKIP LOCKED;

  IF job IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.payouts
  SET status = 'PROCESSING', updated_at = NOW()
  WHERE id = job.id;

  RETURN job;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ─── 3. Settle boundary: KYC rechecked under the payout-row lock ─────────────
-- Body carried forward verbatim from 20260911000000 → 20261015000000 (the
-- latest deployed definition) with ONE insertion: gate 3b below. Everything
-- else — input assertions, FOR UPDATE serialization, PROCESSED replay
-- short-circuit, tcs_remittance_log insert-if-absent with self-healing
-- absolute sets, farmers.cumulative_turnover update, atomic PROCESSED mark —
-- is unchanged.
CREATE OR REPLACE FUNCTION public.settle_payout_tcs(
  p_payout_id UUID,
  p_gross_amount BIGINT,
  p_tcs_amount BIGINT,
  p_net_amount BIGINT,
  p_cumulative_turnover BIGINT,
  p_financial_year TEXT,
  p_financial_quarter TEXT,
  p_rate_applied NUMERIC(5, 4),
  p_pan_provided BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payout public.payouts;
  v_tcs_row_id UUID;
  v_authoritative_turnover BIGINT;
  v_authoritative_tcs BIGINT;
  v_authoritative_net BIGINT;
  v_settled_tcs BIGINT;
  v_settled_net BIGINT;
  v_settled_turnover BIGINT;
  v_is_replayed BOOLEAN := false;
  v_kyc_status TEXT;
BEGIN
  -- 1. Input Validation & Integrity Assertions
  IF p_payout_id IS NULL THEN
    RAISE EXCEPTION 'settle_payout_tcs: p_payout_id cannot be NULL';
  END IF;

  IF p_cumulative_turnover IS NULL OR p_cumulative_turnover < 0 THEN
    RAISE EXCEPTION 'settle_payout_tcs: p_cumulative_turnover must be non-null and >= 0 (got %)', p_cumulative_turnover;
  END IF;

  IF p_gross_amount IS NULL OR p_gross_amount < 0 THEN
    RAISE EXCEPTION 'settle_payout_tcs: p_gross_amount must be non-null and >= 0 (got %)', p_gross_amount;
  END IF;

  IF p_tcs_amount IS NULL OR p_tcs_amount < 0 THEN
    RAISE EXCEPTION 'settle_payout_tcs: p_tcs_amount must be non-null and >= 0 (got %)', p_tcs_amount;
  END IF;

  IF p_net_amount IS NULL OR p_net_amount < 0 THEN
    RAISE EXCEPTION 'settle_payout_tcs: p_net_amount must be non-null and >= 0 (got %)', p_net_amount;
  END IF;

  IF p_tcs_amount > p_gross_amount THEN
    RAISE EXCEPTION 'settle_payout_tcs: p_tcs_amount (%) cannot exceed p_gross_amount (%)', p_tcs_amount, p_gross_amount;
  END IF;

  -- 2. Lock Payout Row Exclusively
  SELECT * INTO v_payout FROM public.payouts
  WHERE id = p_payout_id
  FOR UPDATE;

  IF v_payout.id IS NULL THEN
    RAISE EXCEPTION 'settle_payout_tcs: payout % not found', p_payout_id;
  END IF;

  -- 3. Double-Disbursement & Financial Conservation Guards
  IF p_gross_amount <> v_payout.amount THEN
    RAISE EXCEPTION 'settle_payout_tcs: gross amount % does not match payout amount %', p_gross_amount, v_payout.amount;
  END IF;

  IF p_net_amount <> (v_payout.amount - p_tcs_amount) THEN
    RAISE EXCEPTION 'settle_payout_tcs: net amount % does not balance with gross % and tcs %', p_net_amount, v_payout.amount, p_tcs_amount;
  END IF;

  -- 4. Idempotency Gate 1: Already settled -> replay no-op
  IF v_payout.status = 'PROCESSED' THEN
    RETURN jsonb_build_object(
      'replayed', true,
      'payout_id', p_payout_id,
      'tcs_deducted', COALESCE(v_payout.tcs_amount, 0),
      'net_amount', COALESCE(v_payout.net_amount, v_payout.amount)
    );
  END IF;

  -- 3b. WO-E F-01 (r242): KYC recheck under the lock. Closes the
  -- claim->settle race (KYC revoked between the two calls) and covers any
  -- pre-r242 queue rows that were claimed before this migration shipped.
  -- STRUCTURED refusal, not an exception: a KYC hold is a state, not a
  -- retryable error — the cron must not burn retry_count on it. The row
  -- moves to HELD_FOR_REVIEW, the single door an admin can open.
  SELECT f.payout_kyc_status
  INTO v_kyc_status
  FROM public.farmers f
  WHERE f.id = v_payout.farmer_id;

  IF v_kyc_status IS DISTINCT FROM 'VERIFIED' THEN
    UPDATE public.payouts
    SET status = 'HELD_FOR_REVIEW',
        updated_at = NOW(),
        error_message = 'settlement refused (WO-E r242): farmer payout KYC not VERIFIED'
    WHERE id = p_payout_id;

    RETURN jsonb_build_object(
      'settled', false,
      'kyc_hold', true,
      'payout_id', p_payout_id
    );
  END IF;

  -- 5. Check if an audit row ALREADY exists (crashed legacy run or replay)
  SELECT cumulative_turnover, tcs_amount, net_payout
  INTO v_authoritative_turnover, v_authoritative_tcs, v_authoritative_net
  FROM public.tcs_remittance_log
  WHERE payout_id = p_payout_id::text;

  IF v_authoritative_turnover IS NOT NULL OR v_authoritative_tcs IS NOT NULL THEN
    -- Branch D: Replay recovery path. An audit row already exists in tcs_remittance_log.
    -- Its values are authoritative. Self-healing absolute set.
    v_settled_tcs := COALESCE(v_authoritative_tcs, 0);
    v_settled_net := COALESCE(v_authoritative_net, v_payout.amount - v_settled_tcs);
    v_settled_turnover := COALESCE(v_authoritative_turnover, p_cumulative_turnover);
    v_is_replayed := true;

    UPDATE public.farmers
    SET cumulative_turnover = v_settled_turnover
    WHERE id = v_payout.farmer_id;

  ELSIF p_tcs_amount > 0 THEN
    -- Branch A: Fresh settle with TCS > 0
    INSERT INTO public.tcs_remittance_log (
      farmer_id, payout_id, tcs_amount, gross_amount,
      net_payout, cumulative_turnover,
      financial_year, financial_quarter,
      rate_applied, pan_provided
    )
    VALUES (
      v_payout.farmer_id, p_payout_id::text, p_tcs_amount, p_gross_amount,
      p_net_amount, p_cumulative_turnover,
      p_financial_year, p_financial_quarter,
      p_rate_applied, p_pan_provided
    )
    ON CONFLICT (payout_id) WHERE payout_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_tcs_row_id;

    IF v_tcs_row_id IS NOT NULL THEN
      -- Fresh insert succeeded
      v_settled_tcs := p_tcs_amount;
      v_settled_net := p_net_amount;
      v_settled_turnover := p_cumulative_turnover;
    ELSE
      -- Concurrency edge case: audit row was inserted concurrently
      SELECT cumulative_turnover, tcs_amount, net_payout
      INTO v_authoritative_turnover, v_authoritative_tcs, v_authoritative_net
      FROM public.tcs_remittance_log
      WHERE payout_id = p_payout_id::text;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'settle_payout_tcs: concurrent audit row insertion conflict but row not found for payout %', p_payout_id;
      END IF;

      v_settled_tcs := COALESCE(v_authoritative_tcs, 0);
      v_settled_net := COALESCE(v_authoritative_net, v_payout.amount - v_settled_tcs);
      v_settled_turnover := COALESCE(v_authoritative_turnover, p_cumulative_turnover);
      v_is_replayed := true;
    END IF;

    UPDATE public.farmers
    SET cumulative_turnover = v_settled_turnover
    WHERE id = v_payout.farmer_id;

  ELSE
    -- Branch B (Fresh zero-TCS settle) & Branch E (Replay of crashed zero-TCS):
    -- Zero-TCS items (smallholder farmers < 50L) NEVER write an audit row.
    -- Caller-computed values are authoritative.
    v_settled_tcs := 0;
    v_settled_net := p_net_amount;
    v_settled_turnover := p_cumulative_turnover;

    UPDATE public.farmers
    SET cumulative_turnover = v_settled_turnover
    WHERE id = v_payout.farmer_id;
  END IF;

  -- 6. Atomically Mark Payout as PROCESSED
  UPDATE public.payouts
  SET status = 'PROCESSED',
      tcs_amount = v_settled_tcs,
      net_amount = v_settled_net,
      processed_at = NOW(),
      updated_at = NOW(),
      error_message = NULL
  WHERE id = p_payout_id;

  RETURN jsonb_build_object(
    'replayed', v_is_replayed,
    'payout_id', p_payout_id,
    'tcs_deducted', v_settled_tcs,
    'net_amount', v_settled_net
  );
END;
$$;

-- ─── 4. Privilege lockdown via catalog enumeration (AGENTS.md §2/§3) ─────────
-- No static signatures: every deployed overload of the money-boundary RPCs
-- is revoked from PUBLIC/anon/authenticated and granted to service_role only.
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
      AND p.proname IN (
        'claim_payout_for_processing',
        'settle_payout_tcs',
        'quarantine_unverified_pending_payouts'
      )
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
