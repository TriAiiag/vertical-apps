-- Migration: recreate claim_pending_refund + re-assert refund CHECK vocabulary
-- Round: 10 (independent verification auditor, Super Z — round-9 multi-hat review)
-- Fixes:
--   F1 (P0): claim_pending_refund() was created by 20260805000007:25 and dropped
--        by the 20260818100004 consolidated RPC drop-list, never recreated.
--        The process-refunds cron calls rpc('claim_pending_refund'); the error
--        was ignored and the route answered a false-green 'No pending refunds'
--        while every refund stayed PENDING forever. Function body below is
--        byte-faithful to the 20260805000007 original (claim semantics:
--        PENDING or stale PROCESSING > 5 min, retry_count < 3,
--        FOR UPDATE SKIP LOCKED).
--   F2 (P1, defensive re-assert): orders.payment_status CHECK must accept
--        'REFUND_INITIATED' (admin refund route writes it). Round-7's
--        20260826000000 already adds it; this re-assert is idempotent when
--        stacked after it and delivers the fix if round-7 is absent.

-- 1. Recreate the atomic refund-job claim RPC --------------------------------
CREATE OR REPLACE FUNCTION public.claim_pending_refund()
RETURNS public.escrow_ledger AS $$
DECLARE
    job public.escrow_ledger;
BEGIN
    SELECT * INTO job FROM public.escrow_ledger
    WHERE type = 'ESCROW_REFUND'
      AND (status = 'PENDING' OR
           (status = 'PROCESSING' AND updated_at < NOW() - INTERVAL '5 minutes'))
      AND retry_count < 3
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF job IS NULL THEN RETURN NULL; END IF;

    UPDATE public.escrow_ledger SET status = 'PROCESSING', updated_at = NOW()
    WHERE id = job.id;

    RETURN job;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.claim_pending_refund FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_pending_refund TO authenticated, service_role;

-- 2. Re-assert the canonical orders.payment_status vocabulary --------------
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
    WHERE con.conrelid = 'public.orders'::regclass
      AND con.contype = 'c'
      AND att.attname = 'payment_status'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END
$$;

ALTER TABLE public.orders
ADD CONSTRAINT orders_payment_status_allowed
CHECK (payment_status IN (
  'COD_PENDING', 'COD_PAID', 'PENDING', 'PAID',
  'FAILED', 'REFUNDED', 'REFUND_INITIATED'
));
