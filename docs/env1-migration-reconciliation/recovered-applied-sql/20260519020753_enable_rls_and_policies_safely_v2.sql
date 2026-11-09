-- RECOVERED: applied SQL for remote-ledger entry 20260519020753 (ledger name: enable_rls_and_policies_safely_v2)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
ALTER TABLE public.harvest_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow authenticated inserts" ON public.harvest_logs;
CREATE POLICY "Allow authenticated inserts" ON public.harvest_logs FOR INSERT WITH CHECK (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Allow authenticated select" ON public.harvest_logs;
CREATE POLICY "Allow authenticated select" ON public.harvest_logs FOR SELECT USING (auth.role() = 'authenticated');

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow users to read own wallet" ON public.wallets;
CREATE POLICY "Allow users to read own wallet" ON public.wallets FOR SELECT USING (auth.uid() = customer_id);
DROP POLICY IF EXISTS "System full access" ON public.wallets;
CREATE POLICY "System full access" ON public.wallets FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow users to read own transactions" ON public.wallet_transactions;
CREATE POLICY "Allow users to read own transactions" ON public.wallet_transactions FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM public.wallets 
        WHERE wallets.id = wallet_transactions.wallet_id 
          AND wallets.customer_id = auth.uid()
      )
  );
DROP POLICY IF EXISTS "System full transaction access" ON public.wallet_transactions;
CREATE POLICY "System full transaction access" ON public.wallet_transactions FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.harvest_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all authenticated operations" ON public.harvest_log;
CREATE POLICY "Allow all authenticated operations" ON public.harvest_log FOR ALL USING (auth.role() = 'authenticated');

ALTER TABLE public.neighborhood_clusters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read neighborhood clusters" ON public.neighborhood_clusters;
CREATE POLICY "Public read neighborhood clusters" ON public.neighborhood_clusters FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin write neighborhood clusters" ON public.neighborhood_clusters;
CREATE POLICY "Admin write neighborhood clusters" ON public.neighborhood_clusters FOR ALL USING (auth.role() = 'service_role');

ALTER TABLE public.group_buy_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read group buys" ON public.group_buy_orders;
CREATE POLICY "Public read group buys" ON public.group_buy_orders FOR SELECT USING (true);
DROP POLICY IF EXISTS "Allow creation of group buys" ON public.group_buy_orders;
CREATE POLICY "Allow creation of group buys" ON public.group_buy_orders FOR INSERT WITH CHECK (auth.role() = 'authenticated');

ALTER TABLE public.ai_security_policies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read policies" ON public.ai_security_policies;
CREATE POLICY "Authenticated read policies" ON public.ai_security_policies FOR SELECT USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin manage policies" ON public.ai_security_policies;
CREATE POLICY "Admin manage policies" ON public.ai_security_policies FOR ALL USING (auth.role() = 'service_role');
