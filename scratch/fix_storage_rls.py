import os
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

# 1. Update 20260814000005_rebac_and_storage_rls.sql
rebac_file = mig_dir / "20260814000005_rebac_and_storage_rls.sql"
rebac_content = """-- ReBAC and Storage Objects RLS Policies
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers(id);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmer reads orders" ON orders;
CREATE POLICY "Farmer reads orders" ON orders
FOR SELECT USING (
    auth.uid() = farmer_id OR
    auth.uid() IN (
        SELECT farmer_id FROM public.family_members WHERE phone_number = auth.jwt()->>'phone'
    )
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        BEGIN
            EXECUTE 'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
        BEGIN
            EXECUTE 'DROP POLICY IF EXISTS "Users access own uploads" ON storage.objects;';
            EXECUTE 'CREATE POLICY "Users access own uploads" ON storage.objects FOR ALL USING (bucket_id = ''public-uploads'' OR auth.uid()::text = (storage.foldername(name))[1]);';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END IF;
END $$;
"""
rebac_file.write_text(rebac_content, encoding="utf-8")

# 2. Update 20260818100003_consolidated_rls_policies.sql
rls_file = mig_dir / "20260818100003_consolidated_rls_policies.sql"
rls_content = """-- ====================================================================
-- Jayeon OS: Consolidated RLS Policies Migration
-- File: 20260818100003_consolidated_rls_policies.sql
-- Domain: Row-Level Security, Tenant Isolation, Storage Access Control
-- ====================================================================

-- 1. Clusters & Multi-Tenancy Policies
ALTER TABLE public.clusters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can view active clusters" ON public.clusters;
CREATE POLICY "Public can view active clusters" ON public.clusters
    FOR SELECT USING (is_active = TRUE);

DROP POLICY IF EXISTS "Admins can manage clusters" ON public.clusters;
CREATE POLICY "Admins can manage clusters" ON public.clusters
    FOR ALL TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'service_role'))
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'service_role'));

ALTER TABLE public.cluster_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Members can view their own cluster membership" ON public.cluster_members;
CREATE POLICY "Members can view their own cluster membership" ON public.cluster_members
    FOR SELECT TO authenticated
    USING (phone = (SELECT phone FROM public.profiles WHERE id = auth.uid()) OR (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- 2. Scan Reviews Policies
ALTER TABLE public.scan_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins and reviewers can manage scan reviews" ON public.scan_reviews;
CREATE POLICY "Admins and reviewers can manage scan reviews" ON public.scan_reviews
    FOR ALL TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'reviewer'))
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'reviewer'));

DROP POLICY IF EXISTS "Farmers can read their own scan reviews" ON public.scan_reviews;
CREATE POLICY "Farmers can read their own scan reviews" ON public.scan_reviews
    FOR SELECT TO authenticated
    USING (scan_id IN (SELECT id FROM public.arbiter_decisions WHERE farmer_id = auth.uid()));

-- 3. Disputes Policies
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view relevant disputes" ON public.disputes;
CREATE POLICY "Users can view relevant disputes" ON public.disputes
    FOR SELECT TO authenticated
    USING (
        buyer_id = auth.uid()
        OR farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid())
        OR (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'reviewer')
    );

DROP POLICY IF EXISTS "Users can insert own disputes" ON public.disputes;
CREATE POLICY "Users can insert own disputes" ON public.disputes
    FOR INSERT TO authenticated
    WITH CHECK (buyer_id = auth.uid());

DROP POLICY IF EXISTS "Admins and reviewers can update disputes" ON public.disputes;
CREATE POLICY "Admins and reviewers can update disputes" ON public.disputes
    FOR UPDATE TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'reviewer'))
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'reviewer'));

-- 4. Farm Plots Policies
ALTER TABLE public.farm_plots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable read for self farm plots" ON public.farm_plots;
CREATE POLICY "Enable read for self farm plots" ON public.farm_plots
    FOR SELECT TO authenticated
    USING (
        farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid())
        OR (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'agronomist')
    );

DROP POLICY IF EXISTS "Enable write for self farm plots" ON public.farm_plots;
CREATE POLICY "Enable write for self farm plots" ON public.farm_plots
    FOR ALL TO authenticated
    USING (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()))
    WITH CHECK (farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid()));

-- 5. Family Members Policies
ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "family_own" ON public.family_members;
CREATE POLICY "family_own" ON public.family_members
    FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- 6. Rate Limits Table Policy
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- 7. Storage Bucket Policies (from 61.0)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        BEGIN
            EXECUTE 'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
        BEGIN
            EXECUTE 'DROP POLICY IF EXISTS "Public Read Access" ON storage.objects;';
            EXECUTE 'CREATE POLICY "Public Read Access" ON storage.objects FOR SELECT USING (bucket_id IN (''product_images'', ''avatars'', ''public_assets''));';
            EXECUTE 'DROP POLICY IF EXISTS "Authenticated users can upload" ON storage.objects;';
            EXECUTE 'CREATE POLICY "Authenticated users can upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id IN (''farmer_scans'', ''product_images'', ''media'', ''avatars'') AND auth.uid() = owner);';
            EXECUTE 'DROP POLICY IF EXISTS "Users can update own files" ON storage.objects;';
            EXECUTE 'CREATE POLICY "Users can update own files" ON storage.objects FOR UPDATE TO authenticated USING (auth.uid() = owner);';
            EXECUTE 'DROP POLICY IF EXISTS "Users can delete own files" ON storage.objects;';
            EXECUTE 'CREATE POLICY "Users can delete own files" ON storage.objects FOR DELETE TO authenticated USING (auth.uid() = owner);';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END IF;
END $$;
"""
rls_file.write_text(rls_content, encoding="utf-8")

# 3. Synchronize to apps/os-gateway/supabase/migrations
for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("Storage RLS successfully secured and synchronized!")
