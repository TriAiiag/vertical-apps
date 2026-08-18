-- Migration to create the ledger imbalance RPC for the daily cron assertion

CREATE OR REPLACE FUNCTION get_ledger_imbalance()
RETURNS numeric
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    ABS(SUM(CASE WHEN type = 'CREDIT' THEN amount ELSE 0 END) -
        SUM(CASE WHEN type = 'DEBIT' THEN amount ELSE 0 END)),
    0
  )
  FROM wallet_ledgers;
$$;
