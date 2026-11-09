-- RECOVERED: applied SQL for remote-ledger entry 20260519020942 (ledger name: add_request_id_to_ai_usage_log)
-- created_by: surekhasurekha1679@gmail.com | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source file absent from all reachable git refs; forensic record only, NOT a runnable migration set
ALTER TABLE public.ai_usage_log ADD COLUMN IF NOT EXISTS request_id TEXT;
