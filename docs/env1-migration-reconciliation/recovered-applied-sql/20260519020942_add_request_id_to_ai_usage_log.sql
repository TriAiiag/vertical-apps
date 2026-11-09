-- RECOVERED: applied SQL for remote-ledger entry 20260519020942 (ledger name: add_request_id_to_ai_usage_log)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
ALTER TABLE public.ai_usage_log ADD COLUMN IF NOT EXISTS request_id TEXT;
