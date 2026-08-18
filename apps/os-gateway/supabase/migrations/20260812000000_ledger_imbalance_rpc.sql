-- Migration to create the ledger imbalance RPC for the daily cron assertion

CREATE OR REPLACE FUNCTION public.get_ledger_imbalance()
RETURNS numeric
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    ABS(SUM(credit) - SUM(debit)),
    0
  )
  FROM public.wallet_ledgers;
$$;

REVOKE EXECUTE ON FUNCTION public.get_ledger_imbalance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ledger_imbalance() TO authenticated, service_role;
