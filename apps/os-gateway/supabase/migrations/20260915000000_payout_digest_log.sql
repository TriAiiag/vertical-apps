-- A1 (issue #55, approved Design A′ — skeptic Turn 3 ACCEPT, 2026-09-15) —
-- WhatsApp escrow-release digest: notification bookkeeping table + RPCs.
--
-- Design invariants (the debate's hard-won core, Round 2 §4 as accepted):
--   * The MONEY table (payouts) carries ZERO notification state — delivery
--     bookkeeping lives here, on payout_digest_log (HOT-update / index-churn
--     doctrine; the schema-swap alternative was argued and rejected).
--   * Claim-first: the claim row exists BEFORE any send. A crash between
--     claim and mark leaves sent_at NULL, which covers NOTHING in the
--     anti-join — the payout set simply waits for a later run
--     (at-least-once, delay-not-loss).
--   * Forward-only: no row-removal statements anywhere (CLAUDE.md
--     migration law). An attempts-exhausted row is a permanent tombstone
--     for that farmer-day; its payouts stay uncovered and re-enter the
--     next day's digest.
--   * covered_payout_ids is frozen at claim time: anti-join coverage is
--     EXACTLY the set the message described — no drift between what the
--     farmer was told and what the system considers notified.
--   * Takeover (crash recovery): re-claiming an unsent row while attempts
--     remain (cap 3, the payout-drain retry discipline) lets a same-day
--     re-run recover a crashed pass; a SENT row can never be re-claimed.
--
-- DPDP (C-5, skeptic-accepted default): farmers.payout_digest_opt_out
-- NULL = opted-in for aggregated transactional money digests
-- (purpose-limitation: core service fulfillment); TRUE = opted out.
--
-- Two-tree mirror discipline (GAP-6 class): this file is byte-identical in
-- supabase/migrations/ and apps/os-gateway/supabase/migrations/ — enforced
-- by the phase0-calibration mirror tripwire at CI time.

CREATE TABLE IF NOT EXISTS public.payout_digest_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES public.farmers (id) ON DELETE CASCADE,
  digest_date DATE NOT NULL,
  total_net_paise BIGINT NOT NULL DEFAULT 0,
  order_count INTEGER NOT NULL DEFAULT 0,
  covered_payout_ids UUID [] NOT NULL DEFAULT '{}',
  sent_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (farmer_id, digest_date)
);

-- FK companion (CLAUDE.md law): the UNIQUE(farmer_id, digest_date)
-- constraint's backing index is farmer_id-leading, so the law is already
-- satisfied — a separate single-column index would duplicate it.
-- RLS: enabled with ZERO policies — deny-by-default for anon/authenticated;
-- the only writer is the service-role digest route (defense in depth:
-- RLS deny + the REVOKE below).

ALTER TABLE public.payout_digest_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.payout_digest_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payout_digest_log TO service_role;

-- DPDP consent default (C-5): NULL = opted-in (transactional digest under
-- purpose-limitation / legitimate interest — the skeptic's Turn-3 ruling);
-- TRUE = explicit opt-out. NULL-vs-FALSE distinction preserves "explicitly
-- re-opted-in after opting out" for a future in-app preference surface.
ALTER TABLE public.farmers
ADD COLUMN IF NOT EXISTS payout_digest_opt_out BOOLEAN DEFAULT NULL;

-- Claim + select, atomically per farmer. Returns the farmers THIS call
-- claimed (fresh insert OR takeover of an unsent, attempts-below-cap row);
-- sent rows and exhausted tombstones return nothing.
--
-- Selection semantics (each clause load-bearing, see route header):
--   status IN ('PENDING','PROCESSED')  — HELD_* and FAILED never summed
--     (Trap 2); a HELD_FOR_REVIEW payout that an admin later approves
--     flips IN PLACE (same id, verified: api/admin/payouts/[id]/review)
--     and is picked up by the next run — the anti-join's crown jewel.
--   COALESCE(net_amount, amount)       — PENDING rows carry NULL net until
--     settle_payout_tcs runs; gross is the honest pre-settlement figure
--     (the message says "processing continues", never "paid").
--   NOT EXISTS over sent digests only  — NULL-safe by construction (a
--     naive NOT IN over unnest is one refactor from silently emptying
--     every farmer's digest); stale-NULL claims cover nothing (T6).
--   created_at > p_cold_start_cutoff   — day-one backfill guard (C-4).
--     WINDOW-FREE otherwise: a created_at date-window predicate is
--     forbidden (it would permanently skip boundary payouts).
--   ORDER BY oldest uncovered payout   — the cap is a checkpoint, not a
--     loss: farmers beyond it stay uncovered and are first in line
--     tomorrow.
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
    ORDER BY e.oldest_at ASC
    LIMIT p_limit
  LOOP
    -- RETURNING INTO leaves the variable UNCHANGED when no row lands —
    -- reset per iteration or a lost claim echoes the previous farmer's id.
    v_id := NULL;

    -- Claim-first with takeover: only the claimer proceeds. The DO UPDATE
    -- branch refreshes the claim's snapshot (totals + covered ids) so the
    -- row always describes the CURRENT selection at claim time.
    INSERT INTO public.payout_digest_log (
      farmer_id,
      digest_date,
      total_net_paise,
      order_count,
      covered_payout_ids,
      attempts
    )
    VALUES (
      r.farmer_id,
      p_digest_date,
      r.total_net_paise,
      r.order_count,
      r.payout_ids,
      1
    )
    ON CONFLICT (farmer_id, digest_date) DO UPDATE
      SET attempts = public.payout_digest_log.attempts + 1,
          total_net_paise = EXCLUDED.total_net_paise,
          order_count = EXCLUDED.order_count,
          covered_payout_ids = EXCLUDED.covered_payout_ids,
          updated_at = NOW()
      WHERE public.payout_digest_log.sent_at IS NULL
        AND public.payout_digest_log.attempts < 3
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

-- CLAUDE.md privilege-inheritance law: anon/authenticated inherit EXECUTE
-- from PUBLIC unless revoked explicitly.
REVOKE EXECUTE ON FUNCTION public.claim_payout_digest_batch(DATE, TIMESTAMPTZ, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_payout_digest_batch(DATE, TIMESTAMPTZ, INTEGER) TO service_role;

-- Mark-sent — idempotent, forward-only: flips sent_at ONLY on an unsent
-- row (a sent row can never be re-marked, and nothing is ever deleted).
-- Totals and covered ids stay frozen at claim time by design.
CREATE OR REPLACE FUNCTION public.mark_payout_digest_sent(
  p_farmer_id UUID,
  p_digest_date DATE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_marked BOOLEAN := FALSE;
BEGIN
  IF p_farmer_id IS NULL OR p_digest_date IS NULL THEN
    RAISE EXCEPTION 'p_farmer_id and p_digest_date are required';
  END IF;

  UPDATE public.payout_digest_log
  SET sent_at = NOW(),
      updated_at = NOW()
  WHERE farmer_id = p_farmer_id
    AND digest_date = p_digest_date
    AND sent_at IS NULL
  RETURNING TRUE INTO v_marked;

  RETURN COALESCE(v_marked, FALSE);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_payout_digest_sent(UUID, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_payout_digest_sent(UUID, DATE) TO service_role;
