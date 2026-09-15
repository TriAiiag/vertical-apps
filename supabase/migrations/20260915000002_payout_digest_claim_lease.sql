-- HOTFIX #61 (findings 1 + 3, chair-verified 2026-09-15) — digest claim
-- lease + dynamic privilege grants.
--
-- Finding 1 (double-send race): the A1 claim's takeover predicate was
-- sent_at-NULL + attempts<3 ONLY. A concurrent runner (withCronLock TTL
-- expiry mid-run — no watchdog exists — or any double-dispatch) evaluated
-- the same eligible set and its DO UPDATE FIRED on rows the origin was
-- still sending: both runners sent, the farmer got duplicate WhatsApp
-- digests, Meta billed twice. Row locks alone cannot fix this: the claim
-- transaction commits BEFORE the route's send loop opens, so FOR UPDATE
-- SKIP LOCKED inside the RPC would be released while sends are still in
-- flight. The fix transplants issue #35's proven INVARIANT instead
-- (claim_payout_for_processing's stale-PROCESSING discipline): takeover
-- is permitted only when the existing claim is STALE.
--
--   * claimed_at is stamped at claim time (fresh insert AND takeover).
--   * A claim younger than v_lease is takeover-proof: the concurrent
--     runner's DO UPDATE WHERE fails, RETURNING stays empty, the farmer
--     is skipped by that runner.
--   * v_lease = 1800s > worst-case capped send loop (100 farmers x 15s
--     WhatsApp timeout = 1500s) and > withCronLock TTL (300s).
--   * Rows created before this migration have claimed_at NULL — treated
--     as stale (no post-deploy lockout of pre-existing unsent claims).
--   * Residual, accepted (at-least-once, the same class as the crash
--     window the A1 design already documents): a pathologically >30-min
--     run can still be taken over mid-flight. Rare duplicate > rare
--     silent loss.
--
-- NEVER remove the lease predicate from the takeover WHERE — the
-- payout-digest route's correctness comment depends on it. Selection
-- semantics are UNCHANGED from 20260915000000 (window-free,
-- status-filtered, anti-join coverage) — pinned by the a1 suites.
--
-- Deadlock guard (PR #62 Antigravity review, 2026-09-15): the claim
-- loop takes conflict-target row locks per farmer, in candidate order,
-- HELD UNTIL RPC COMMIT. payouts.created_at is DEFAULT NOW() — fixed
-- within a transaction — so bulk escrow releases stamp exact ties and
-- MIN(created_at) ties across farmers. Without a total candidate order
-- two runners can permute tied rows and invert their lock order:
-- ERROR 40P01 (deadlock) aborts the whole batch. The farmer_id
-- tie-breaker makes every runner lock in the same sequence — pinned by
-- a1-claim-lease-hotfix ("deadlock guard"). #35's queue RPC is exempt
-- by construction: FOR UPDATE SKIP LOCKED never waits.
--
-- Finding 3 (CLAUDE.md §1 law "Dynamic Function Introspection ... Never
-- hardcode signatures"): the A1 migration's signature-pinned REVOKE/GRANT
-- statements are re-asserted here DYNAMICALLY. The sharper defect beyond
-- 42725: a signature-pinned REVOKE silently misses a future accidental
-- overload (anon would keep EXECUTE on it via PUBLIC inheritance). The
-- DO block below revokes EVERY current overload of both digest RPCs by
-- pg_proc lookup, immune to signature drift in both directions.
--
-- Two-tree mirror discipline (GAP-6 class): this file is byte-identical
-- in supabase/migrations/ and apps/os-gateway/supabase/migrations/ —
-- enforced by the phase0-calibration mirror tripwire at CI time, with a
-- belt pin in a1-claim-lease-hotfix.test.ts.

ALTER TABLE public.payout_digest_log
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

-- FK-companion law check: no new FK and no new index — the lease
-- predicate evaluates on the conflict-target row (backed by the
-- UNIQUE(farmer_id, digest_date) index), never as a scan predicate.

CREATE OR REPLACE FUNCTION public.claim_payout_digest_batch(
  p_digest_date DATE,
  p_cold_start_cutoff TIMESTAMPTZ,
  p_limit INTEGER DEFAULT 100
)
RETURNS TABLE (
  farmer_id UUID,
  phone TEXT,
  total_net_paise BIGINT,
  order_count INTEGER,
  covered_payout_ids UUID []
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r RECORD;
  v_id UUID;
  v_lease INTERVAL := interval '1800 seconds';
BEGIN
  IF p_digest_date IS NULL THEN
    RAISE EXCEPTION 'p_digest_date is required';
  END IF;
  IF p_cold_start_cutoff IS NULL THEN
    RAISE EXCEPTION 'p_cold_start_cutoff is required (day-one backfill guard)';
  END IF;
  IF p_limit IS NULL OR p_limit <= 0 OR p_limit > 500 THEN
    RAISE EXCEPTION 'p_limit out of range (1..500): %', p_limit;
  END IF;

  FOR r IN
    WITH eligible AS (
      SELECT
        p.farmer_id AS farmer_id,
        SUM(COALESCE(p.net_amount, p.amount)) AS total_net_paise,
        COUNT(*) AS order_count,
        array_agg(p.id) AS payout_ids,
        MIN(p.created_at) AS oldest_at
      FROM public.payouts p
      WHERE p.status IN ('PENDING', 'PROCESSED')
        AND p.created_at > p_cold_start_cutoff
        AND NOT EXISTS (
          SELECT 1
          FROM public.payout_digest_log dl
          WHERE dl.farmer_id = p.farmer_id
            AND dl.sent_at IS NOT NULL
            AND p.id = ANY (dl.covered_payout_ids)
        )
      GROUP BY p.farmer_id
    )
    SELECT
      e.farmer_id,
      e.total_net_paise,
      e.order_count,
      e.payout_ids,
      f.phone,
      e.oldest_at
    FROM eligible e
    JOIN public.farmers f ON f.id = e.farmer_id
    WHERE f.payout_digest_opt_out IS NOT TRUE
    ORDER BY e.oldest_at ASC, e.farmer_id ASC
    LIMIT p_limit
  LOOP
    -- RETURNING INTO leaves the variable UNCHANGED when no row lands —
    -- reset per iteration or a lost claim echoes the previous farmer's id.
    v_id := NULL;

    -- Claim-first with LEASE-GATED takeover: only the claimer proceeds,
    -- and a takeover requires the existing claim to be STALE (#61). The
    -- DO UPDATE branch refreshes the claim's snapshot (totals + covered
    -- ids) so the row always describes the CURRENT selection at claim
    -- time.
    INSERT INTO public.payout_digest_log (
      farmer_id,
      digest_date,
      total_net_paise,
      order_count,
      covered_payout_ids,
      claimed_at,
      attempts
    )
    VALUES (
      r.farmer_id,
      p_digest_date,
      r.total_net_paise,
      r.order_count,
      r.payout_ids,
      NOW(),
      1
    )
    ON CONFLICT (farmer_id, digest_date) DO UPDATE
      SET attempts = public.payout_digest_log.attempts + 1,
          total_net_paise = EXCLUDED.total_net_paise,
          order_count = EXCLUDED.order_count,
          covered_payout_ids = EXCLUDED.covered_payout_ids,
          claimed_at = NOW(),
          updated_at = NOW()
      WHERE public.payout_digest_log.sent_at IS NULL
        AND public.payout_digest_log.attempts < 3
        AND (
          public.payout_digest_log.claimed_at IS NULL
          OR public.payout_digest_log.claimed_at < NOW() - v_lease
        )
    RETURNING id INTO v_id;

    IF v_id IS NOT NULL THEN
      farmer_id := r.farmer_id;
      phone := r.phone;
      total_net_paise := r.total_net_paise;
      order_count := r.order_count;
      covered_payout_ids := r.payout_ids;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;

-- Finding 3 remediation — dynamic, overload-complete privilege grants
-- (CLAUDE.md §1 "Dynamic Function Introspection"; house pattern:
-- 20260818100004_consolidated_rpc_functions.sql,
-- 20260817000000_security_advisor_hardening.sql). Revokes EVERY overload
-- of both digest RPCs from PUBLIC/anon/authenticated and re-grants
-- service_role, so an accidental future overload cannot inherit EXECUTE
-- from PUBLIC silently.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT p.proname,
           pg_get_function_identity_arguments(p.oid) AS f_args
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public'
      AND p.proname IN ('claim_payout_digest_batch', 'mark_payout_digest_sent')
  ) LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated',
      r.proname, r.f_args
    );
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.%I(%s) TO service_role',
      r.proname, r.f_args
    );
  END LOOP;
END $$;
