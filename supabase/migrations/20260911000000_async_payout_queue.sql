-- ==============================================================================
-- JAYEON OS — ASYNC PAYOUT QUEUE (issue #35, Option A — ai/approved)
-- ==============================================================================
-- Replaces the serial for-loop payout batch (cron/payout/route.ts) with
-- DB-as-queue claim-based processing, mirroring the shipping
-- claim_pending_refund pattern (20260805000007 / 20260827000001):
--   * claim_payout_for_processing(): FOR UPDATE SKIP LOCKED, 5-min stale
--     reclaim on PROCESSING, retry_count < 3 — one item per call.
--   * settle_payout_tcs(): ONE transaction for TCS insert-if-absent +
--     farmers.cumulative_turnover absolute set + PROCESSED mark
--     (exactly-once; closes the GP-3 double-deduction window).
--   * Partial UNIQUE index on tcs_remittance_log(payout_id) — belt-and-braces
--     idempotency guard at the DB layer (C-4 precedent on escrow_ledger).
--
-- GP-5 context: the legacy code path was gated behind ENABLE_TCS (default
-- OFF, HELD_FOR_COMPLIANCE) so it never ran in production; it also had a
-- latent NOT NULL violation (its INSERT omitted financial_quarter and
-- net_payout, both NOT NULL without defaults) — settle_payout_tcs supplies
-- both, fixing that incidentally.
--
-- Idempotent + forward-only. Re-runnable on existing DBs.

-- ─── 1. Queue columns on payouts ─────────────────────────────────────────────
ALTER TABLE public.payouts
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- updated_at is the claim LEASE timestamp: claim_payout_for_processing()
-- stamps it on every claim; the route's failure-path UPDATE stamps it on
-- every retry/FAILED write. No trigger (payouts has no set_updated_at
-- trigger — same deliberate design as escrow_ledger, where updated_at is
-- only meaningful for lease/staleness, not row modification audit).

-- ─── 2. Extend status vocabulary with PROCESSING ─────────────────────────────
-- DO-block drop/re-add per the 20260827000001 precedent (idempotent when
-- stacked; the inline CHECK from 20260823000000 carries an auto-generated
-- name so we drop by catalog lookup, not by name).
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  FOR v_constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_attribute att
      ON att.attrelid = con.conrelid
     AND att.attnum = ANY (con.conkey)
    WHERE con.conrelid = 'public.payouts'::regclass
      AND con.contype = 'c'
      AND att.attname = 'status'
  LOOP
    EXECUTE format('ALTER TABLE public.payouts DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END
$$;

ALTER TABLE public.payouts
ADD CONSTRAINT payouts_status_allowed
CHECK (status IN ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED', 'HELD_FOR_COMPLIANCE'));

-- ─── 3. Claim RPC (mirror of claim_pending_refund semantics) ────────────────
CREATE OR REPLACE FUNCTION public.claim_payout_for_processing()
RETURNS public.payouts AS $$
DECLARE
    job public.payouts;
BEGIN
    SELECT * INTO job FROM public.payouts
    WHERE (status = 'PENDING' OR
           (status = 'PROCESSING' AND updated_at < NOW() - INTERVAL '5 minutes'))
      AND retry_count < 3
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF job IS NULL THEN RETURN NULL; END IF;

    UPDATE public.payouts
    SET status = 'PROCESSING', updated_at = NOW()
    WHERE id = job.id;

    RETURN job;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Tighter than the refund mirror (which also grants authenticated): the
-- payout cron is the ONLY caller and runs with the service_role key. Farmers
-- must never be able to drive their own payout processing.
REVOKE EXECUTE ON FUNCTION public.claim_payout_for_processing() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_payout_for_processing() TO service_role;

-- ─── 4. Settle RPC (atomic exactly-once settlement) ─────────────────────────
-- Caller (route) computes TCS via calculateTCS() in TypeScript — single
-- source of domain truth — and passes the results here. This function owns
-- the WRITE side atomicity:
--   a) FOR UPDATE on the payout row serializes concurrent settles;
--   b) PROCESSED status check short-circuits replays;
--   c) TCS audit row insert is ON CONFLICT DO NOTHING — the RETURNING tells
--      us whether THIS transaction wrote it;
--   d) on the replay path the committed audit row's own values are the
--      authoritative turnover/tcs/net (self-healing absolute set — correct
--      for every legacy crash window of the pre-#35 code);
--   e) turnover update + PROCESSED mark happen in the SAME transaction as
--      the insert — Postgres atomicity closes the GP-3 window.
CREATE OR REPLACE FUNCTION public.settle_payout_tcs(
    p_payout_id UUID,
    p_tcs_amount BIGINT,
    p_gross_amount BIGINT,
    p_cumulative_turnover BIGINT,
    p_net_amount BIGINT,
    p_financial_year TEXT,
    p_financial_quarter TEXT,
    p_rate_applied NUMERIC(5,4),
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
    v_settled_tcs BIGINT;
    v_settled_net BIGINT;
BEGIN
    SELECT * INTO v_payout FROM public.payouts
    WHERE id = p_payout_id
    FOR UPDATE;

    IF v_payout.id IS NULL THEN
        RAISE EXCEPTION 'settle_payout_tcs: payout % not found', p_payout_id;
    END IF;

    -- Idempotency gate 1: already settled -> replay no-op
    IF v_payout.status = 'PROCESSED' THEN
        RETURN jsonb_build_object(
            'replayed', true,
            'payout_id', p_payout_id,
            'tcs_deducted', v_payout.tcs_amount,
            'net_amount', v_payout.net_amount
        );
    END IF;

    IF p_tcs_amount > 0 THEN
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
    ELSE
        -- Zero-TCS items never write an audit row; the PROCESSED mark below
        -- is their idempotency gate.
        v_tcs_row_id := NULL;
    END IF;

    IF v_tcs_row_id IS NOT NULL THEN
        -- Fresh settle: caller-computed absolutes are authoritative.
        v_settled_tcs := p_tcs_amount;
        v_settled_net := p_net_amount;

        UPDATE public.farmers
        SET cumulative_turnover = p_cumulative_turnover
        WHERE id = v_payout.farmer_id;
    ELSE
        -- Replay path: an audit row already exists (a crashed legacy run or
        -- a stale-reclaim race). Its committed values are authoritative —
        -- re-apply them as absolute sets (idempotent, self-healing).
        SELECT cumulative_turnover, tcs_amount
          INTO v_authoritative_turnover, v_authoritative_tcs
        FROM public.tcs_remittance_log
        WHERE payout_id = p_payout_id::text;

        IF v_authoritative_turnover IS NULL AND v_authoritative_tcs IS NULL THEN
            RAISE EXCEPTION 'settle_payout_tcs: replay for payout % but no audit row exists', p_payout_id;
        END IF;

        v_settled_tcs := COALESCE(v_authoritative_tcs, 0);
        v_settled_net := v_payout.amount - v_settled_tcs;

        UPDATE public.farmers
        SET cumulative_turnover = v_authoritative_turnover
        WHERE id = v_payout.farmer_id;
    END IF;

    UPDATE public.payouts
    SET status = 'PROCESSED',
        tcs_amount = v_settled_tcs,
        net_amount = v_settled_net,
        processed_at = NOW(),
        updated_at = NOW(),
        error_message = NULL
    WHERE id = p_payout_id;

    RETURN jsonb_build_object(
        'replayed', false,
        'payout_id', p_payout_id,
        'tcs_deducted', v_settled_tcs,
        'net_amount', v_settled_net
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.settle_payout_tcs(UUID, BIGINT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, NUMERIC, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_payout_tcs(UUID, BIGINT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, NUMERIC, BOOLEAN) TO service_role;

-- ─── 5. Partial UNIQUE index on tcs_remittance_log(payout_id) ───────────────
-- C-4 precedent (escrow_ledger): Postgres itself rejects a second audit row
-- for the same payout regardless of which code path attempts it. Partial
-- because payout_id is a nullable TEXT column — pre-existing rows with NULL
-- payout_id (if any) are exempt.
--
-- If a database somehow already has duplicate non-NULL payout_ids (the
-- ENABLE_TCS gate means production should not), dedupe BEFORE deploying:
--   DELETE FROM public.tcs_remittance_log t1
--   WHERE t1.payout_id IS NOT NULL
--     AND t1.id <> (
--       SELECT MIN(t2.id) FROM public.tcs_remittance_log t2
--       WHERE t2.payout_id = t1.payout_id
--     );
CREATE UNIQUE INDEX IF NOT EXISTS uq_tcs_log_payout_id
ON public.tcs_remittance_log(payout_id)
WHERE payout_id IS NOT NULL;

-- ─── 6. Claim-scan support index ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_payouts_claimable
ON public.payouts (created_at)
WHERE status IN ('PENDING', 'PROCESSING') AND retry_count < 3;
