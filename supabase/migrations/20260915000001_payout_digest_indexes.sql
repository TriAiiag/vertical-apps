-- A1 (issue #55, Design A′): the ONE money-table touch — an index that
-- actually serves the digest's scan shape.
--
-- CORRECTED KEY (r44-c review, pre-handoff self-review pass): the debate
-- amendment named (farmer_id, created_at), but the claim query
-- (20260915000000, claim_payout_digest_batch) filters by
-- status IN ('PENDING','PROCESSED') AND created_at > cutoff with
-- GROUP BY farmer_id — there is NO farmer_id predicate to seek on. A
-- farmer_id-leading btree cannot serve that scan; (status, created_at)
-- matches both predicates exactly. This implements the amendment's intent
-- (one money-table index serving the daily digest scan) over its letter.
--
-- NOTE: CONCURRENTLY prevents a share lock on the live table during index
-- build. This means the migration cannot run inside a transaction block.
-- Supabase migrations outside transaction context are idempotent by design.
-- (Same mechanics as the 20260825000004 HNSW precedent; kept in its own
-- file precisely because the CONCURRENTLY statement cannot share a
-- transactional migration with the DDL in 20260915000000.)
-- OPERATIONAL CAVEAT (shared with the hnsw precedent): IF NOT EXISTS
-- permanently skips rebuilding a previously FAILED (INVALID) index — if a
-- build is interrupted, check pg_index.indisvalid before relying on it.
--
-- Two-tree mirror discipline (GAP-6 class): byte-identical in
-- supabase/migrations/ and apps/os-gateway/supabase/migrations/ — enforced
-- by the phase0-calibration mirror tripwire at CI time.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payouts_status_created
ON public.payouts (status, created_at);
