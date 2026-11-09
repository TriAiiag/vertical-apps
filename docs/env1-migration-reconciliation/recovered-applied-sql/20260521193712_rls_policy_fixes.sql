-- RECOVERED: applied SQL for remote-ledger entry 20260521193712 (ledger name: rls_policy_fixes)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Fix referral_codes INSERT policy
DROP POLICY IF EXISTS "Allow customers to create their own referral codes" ON public.referral_codes;
CREATE POLICY "Allow service role inserts to referral_codes" ON public.referral_codes
    FOR INSERT TO service_role WITH CHECK (true);

-- Fix referral_balance SELECT policy
DROP POLICY IF EXISTS "Allow customers to view their own referral balance" ON public.referral_balance;
CREATE POLICY "Allow service role access to referral_balance" ON public.referral_balance
    FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated users to view matching balance" ON public.referral_balance
    FOR SELECT TO authenticated USING (
        customer_id IN (
            SELECT id FROM public.customers WHERE phone = (auth.jwt() ->> 'phone')
        )
    );

-- Fix farm_videos INSERT policy
DROP POLICY IF EXISTS "Allow farmers to upload their own videos" ON public.farm_videos;
CREATE POLICY "Allow service role to insert farm videos" ON public.farm_videos
    FOR INSERT TO service_role WITH CHECK (true);

-- Fix product_reviews UPDATE policy
DROP POLICY IF EXISTS "Allow farmers to reply to reviews" ON public.product_reviews;
CREATE POLICY "Allow service role to update reviews" ON public.product_reviews
    FOR UPDATE TO service_role USING (true) WITH CHECK (true);
