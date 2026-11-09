-- RECOVERED: applied SQL for remote-ledger entry 20260519020813 (ledger name: create_deletion_audit_log_table)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
CREATE TABLE IF NOT EXISTS public.deletion_audit_log (
  id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id UUID NOT NULL,
  anonymized_at TIMESTAMPTZ DEFAULT NOW(),
  auth_deleted BOOLEAN DEFAULT false,
  status TEXT DEFAULT 'pending',
  error TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.deletion_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin manage deletion_audit_log" ON public.deletion_audit_log;
CREATE POLICY "Admin manage deletion_audit_log" ON public.deletion_audit_log FOR ALL USING (auth.role() = 'service_role');
