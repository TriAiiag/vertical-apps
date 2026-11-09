-- RECOVERED: applied SQL for remote-ledger entry 20260530094909 (ledger name: 015_enable_rls_exposed_tables)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Jayeone OS Migration: Enable RLS and define policies for remaining tables (015_enable_rls_exposed_tables.sql)

-- 1. Enable RLS explicitly on all 7 tables
ALTER TABLE IF EXISTS public.search_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.crop_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.review_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.agronomist_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notary_key_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notifications ENABLE ROW LEVEL SECURITY;

-- 2. Define solid policies

-- search_analytics (Used internally by gateway via service_role, no public access needed)
DROP POLICY IF EXISTS "service_role_only" ON public.search_analytics;
CREATE POLICY "service_role_only" ON public.search_analytics
  TO service_role
  USING (true)
  WITH CHECK (true);

-- crop_profiles (Public read access, Admin write access)
DROP POLICY IF EXISTS "crop_profiles_public_read" ON public.crop_profiles;
CREATE POLICY "crop_profiles_public_read" ON public.crop_profiles
  FOR SELECT TO public
  USING (true);

DROP POLICY IF EXISTS "crop_profiles_admin_all" ON public.crop_profiles;
CREATE POLICY "crop_profiles_admin_all" ON public.crop_profiles
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin'));

-- review_queue (Admin/Reviewer full access, no public access)
DROP POLICY IF EXISTS "review_queue_admin_reviewer" ON public.review_queue;
CREATE POLICY "review_queue_admin_reviewer" ON public.review_queue
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND (role::text = 'admin' OR role::text = 'reviewer')))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND (role::text = 'admin' OR role::text = 'reviewer')));

-- knowledge_chunks (Public select access for search/RAG, Admin write access)
DROP POLICY IF EXISTS "knowledge_chunks_public_read" ON public.knowledge_chunks;
CREATE POLICY "knowledge_chunks_public_read" ON public.knowledge_chunks
  FOR SELECT TO public
  USING (true);

DROP POLICY IF EXISTS "knowledge_chunks_admin_all" ON public.knowledge_chunks;
CREATE POLICY "knowledge_chunks_admin_all" ON public.knowledge_chunks
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin'));

-- agronomist_assignments (Admin full access)
DROP POLICY IF EXISTS "agronomist_assignments_admin" ON public.agronomist_assignments;
CREATE POLICY "agronomist_assignments_admin" ON public.agronomist_assignments
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin'));

-- notary_key_registry (Public read, Admin manage)
DROP POLICY IF EXISTS "notary_key_registry_public_read" ON public.notary_key_registry;
CREATE POLICY "notary_key_registry_public_read" ON public.notary_key_registry
  FOR SELECT TO public
  USING (true);

DROP POLICY IF EXISTS "notary_key_registry_admin_all" ON public.notary_key_registry;
CREATE POLICY "notary_key_registry_admin_all" ON public.notary_key_registry
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin'));

-- notifications (Recipient or Admin can select, service_role can insert)
DROP POLICY IF EXISTS "notifications_select" ON public.notifications;
CREATE POLICY "notifications_select" ON public.notifications
  FOR SELECT TO authenticated
  USING (
    recipient_id = auth.uid()::text 
    OR recipient_id = (SELECT phone FROM profiles WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin')
  );

DROP POLICY IF EXISTS "notifications_update" ON public.notifications;
CREATE POLICY "notifications_update" ON public.notifications
  FOR UPDATE TO authenticated
  USING (
    recipient_id = auth.uid()::text 
    OR recipient_id = (SELECT phone FROM profiles WHERE id = auth.uid())
  )
  WITH CHECK (
    recipient_id = auth.uid()::text 
    OR recipient_id = (SELECT phone FROM profiles WHERE id = auth.uid())
  );
