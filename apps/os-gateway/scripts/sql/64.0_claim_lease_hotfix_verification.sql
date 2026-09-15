-- ====================================================================
-- #61 HOTFIX live-verification script — digest claim lease semantics.
-- File: 64.0_claim_lease_hotfix_verification.sql
-- Run: TWO psql sessions against a database that has applied the full
--      migration tree through 20260915000002. Sessions are marked
--      [A] and [B]; interleaving is the point (the #37 live-pass
--      precedent: the sandbox CI cannot prove concurrency semantics,
--      a real Postgres can).
--
-- Verifies (issue #61 finding 1 fix):
--   V1  Concurrent claim disjointness — while A holds a FRESH claim,
--       B's claim for the same farmer-day returns NOTHING (takeover is
--       lease-gated; pre-hotfix, B's DO UPDATE fired and both sent).
--   V2  Stale reclaim — once the claim is older than the 1800s lease,
--       a new claim takes over (crash recovery preserved).
--   V3  attempts increments per takeover; attempts-exhausted rows are
--       tombstones (never re-claimed same-day).
--   V4  Sent rows are never re-claimed (unchanged A1 invariant).
--   V5  Dynamic grants — both RPCs' EXECUTE is service_role-only for
--       EVERY overload (finding 3).
-- Cleanup at the bottom reverts everything (test-safe).
-- ====================================================================

-- --------------------------------------------------------------------
-- SETUP (either session)
-- --------------------------------------------------------------------
-- [A]
BEGIN;
INSERT INTO public.farmers (id, phone, payout_digest_opt_out)
VALUES ('11111111-1111-1111-1111-111111111111', '919000000001', NULL)
ON CONFLICT (id) DO UPDATE SET payout_digest_opt_out = NULL;

INSERT INTO public.payouts (id, farmer_id, amount, status, created_at)
VALUES ('22222222-2222-2222-2222-222222222221',
        '11111111-1111-1111-1111-111111111111', 50000, 'PROCESSED',
        now() - interval '1 hour')
ON CONFLICT (id) DO NOTHING;
COMMIT;

-- --------------------------------------------------------------------
-- V1 — concurrent disjointness (the #61 race, closed)
-- --------------------------------------------------------------------
-- [A] claim (returns the farmer — A owns the claim now)
SELECT farmer_id, total_net_paise, order_count
FROM public.claim_payout_digest_batch(
  current_date, now() - interval '7 days', 10);

-- [B] claim IMMEDIATELY (before A marks sent / within the 1800s lease).
-- EXPECTED: zero rows for farmer 11111111-... (pre-hotfix: it returned
-- the SAME farmer — both runners sent).
SELECT farmer_id, total_net_paise, order_count
FROM public.claim_payout_digest_batch(
  current_date, now() - interval '7 days', 10);

-- [A] verify the claim row is still A's (attempts = 1, not 2)
SELECT farmer_id, attempts, claimed_at IS NOT NULL AS has_claim_ts,
       sent_at IS NULL AS unsent
FROM public.payout_digest_log
WHERE farmer_id = '11111111-1111-1111-1111-111111111111'
  AND digest_date = current_date;

-- --------------------------------------------------------------------
-- V2 — stale reclaim (crash recovery preserved)
-- --------------------------------------------------------------------
-- [A] simulate the claim going stale (a crashed runner's row)
UPDATE public.payout_digest_log
SET claimed_at = now() - interval '31 minutes'
WHERE farmer_id = '11111111-1111-1111-1111-111111111111'
  AND digest_date = current_date;

-- [B] EXPECTED: takeover fires (rows returned; attempts now 2)
SELECT farmer_id FROM public.claim_payout_digest_batch(
  current_date, now() - interval '7 days', 10);

SELECT attempts FROM public.payout_digest_log
WHERE farmer_id = '11111111-1111-1111-1111-111111111111'
  AND digest_date = current_date;  -- EXPECTED: 2

-- --------------------------------------------------------------------
-- V3 + V4 — tombstones and sent-row immutability
-- --------------------------------------------------------------------
-- [A] exhaust attempts (two more takeovers → attempts = 3 → tombstone)
UPDATE public.payout_digest_log
SET claimed_at = now() - interval '31 minutes'
WHERE farmer_id = '11111111-1111-1111-1111-111111111111'
  AND digest_date = current_date;
SELECT farmer_id FROM public.claim_payout_digest_batch(
  current_date, now() - interval '7 days', 10);  -- attempts -> 3
UPDATE public.payout_digest_log
SET claimed_at = now() - interval '31 minutes'
WHERE farmer_id = '11111111-1111-1111-1111-111111111111'
  AND digest_date = current_date;
-- [B] EXPECTED: zero rows now (attempts = 3 = tombstone, same-day)
SELECT farmer_id FROM public.claim_payout_digest_batch(
  current_date, now() - interval '7 days', 10);

-- [A] mark sent, then prove a sent row is never re-claimable
SELECT public.mark_payout_digest_sent(
  '11111111-1111-1111-1111-111111111111', current_date);  -- true
UPDATE public.payout_digest_log
SET claimed_at = now() - interval '31 minutes',
    attempts = 0
WHERE farmer_id = '11111111-1111-1111-1111-111111111111'
  AND digest_date = current_date;
-- [B] EXPECTED: zero rows (sent_at IS NOT NULL blocks re-claim forever)
SELECT farmer_id FROM public.claim_payout_digest_batch(
  current_date, now() - interval '7 days', 10);

-- --------------------------------------------------------------------
-- V5 — finding 3: dynamic, overload-complete grants
-- --------------------------------------------------------------------
-- EXPECTED: every row shows service_role only — no PUBLIC/anon/authenticated
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       has_function_privilege('anon',         'public.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', 'EXECUTE') AS anon_can_exec,
       has_function_privilege('authenticated','public.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', 'EXECUTE') AS auth_can_exec,
       has_function_privilege('service_role', 'public.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', 'EXECUTE') AS svc_can_exec
FROM pg_proc p
JOIN pg_namespace n ON p.pronamespace = n.oid
WHERE n.nspname = 'public'
  AND p.proname IN ('claim_payout_digest_batch', 'mark_payout_digest_sent');

-- --------------------------------------------------------------------
-- CLEANUP (revert to pre-test state)
-- --------------------------------------------------------------------
DELETE FROM public.payout_digest_log
WHERE farmer_id = '11111111-1111-1111-1111-111111111111';
DELETE FROM public.payouts
WHERE id = '22222222-2222-2222-2222-222222222221';
DELETE FROM public.farmers
WHERE id = '11111111-1111-1111-1111-111111111111';
