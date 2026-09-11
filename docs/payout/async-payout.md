# Async Payout Queue — Design & Operations (issue #35, Option A)

> Status: implemented on `feat/async-payout`. Approved spec: issue #35
> (skeptic verdict — all GP-1..GP-5 PASS, Option A endorsed, "mathematically
> correct, exactly-once solution"). This file is the ops-facing companion:
> what changed, why it is exactly-once, and how to drive it.

## What changed

The payout cron (`apps/os-gateway/src/app/api/cron/payout/route.ts`) no
longer batch-fetches 50 PENDING rows and serially writes 3 statements per
item. It is now a **DB-as-queue drain loop** mirroring the shipping
`claim_pending_refund` pattern (refund path):

| | Pre-#35 (serial loop) | Post-#35 (claim + settle) |
|---|---|---|
| Fetch | plain `SELECT … status=PENDING LIMIT 50` | `claim_payout_for_processing()` RPC, one item per call |
| Claim / lease | none — any overlap = double work | `FOR UPDATE SKIP LOCKED` → `PROCESSING` + `updated_at` lease |
| Per-item writes | 3 sequential awaits (TCS insert → turnover update → PROCESSED) | one atomic transaction inside `settle_payout_tcs()` |
| Crash mid-item | double-deduction window (GP-3) | transaction rolls back — nothing partial lands |
| Crash mid-batch | tail stranded until next full pass | tail simply remains claimable; stale `PROCESSING` re-claimed after 5-min lease |
| Idempotency backstop | none | partial `UNIQUE INDEX uq_tcs_log_payout_id ON tcs_remittance_log(payout_id) WHERE payout_id IS NOT NULL` |
| Retry ceiling | none | `retry_count < 3` at claim; FAILED at 3 with `error_message` |
| Broken tail visibility | no sweeper (GP-4) | lease expiry IS the sweeper; FAILED rows carry the reason |

Domain logic did **not** move: `calculateTCS` (Section 206C(1H) math), PAN
validation, and Indian FY/quarter computation stay in TypeScript — the
RPCs own only write atomicity. The route keeps its public response contract
(`status`, `processed_count`, `payouts[]`) and adds `replayed_count`.

## The two RPCs

### `claim_payout_for_processing()` → `payouts` row or NULL

- `FOR UPDATE SKIP LOCKED` — concurrent invocations get disjoint items
- claims `PENDING`, or `PROCESSING` older than 5 minutes (stale-lease
  reclaim of crashed workers)
- `retry_count < 3` — exhausted items are never claimable again
- `SECURITY DEFINER`, `REVOKE … FROM PUBLIC, anon`, granted to
  `service_role` ONLY (farmers must never drive their own payouts)

### `settle_payout_tcs(p_payout_id, …)` → JSONB

Single transaction, exactly-once:

1. `FOR UPDATE` on the payout row serializes concurrent settles.
2. `status = 'PROCESSED'` → returns `{"replayed": true}` (idempotent gate).
3. TCS audit insert is `ON CONFLICT (payout_id) … DO NOTHING`; the
   `RETURNING` tells whether **this** transaction wrote it.
4. Fresh path: `farmers.cumulative_turnover` set to the caller-computed
   absolute. Replay path: the **committed audit row's own** values are
   re-applied as absolute sets — self-healing for every legacy crash
   window of the pre-#35 code (insert-without-turnover, or
   turnover-without-PROCESSED).
5. Marks `PROCESSED` with `tcs_amount`/`net_amount`/`processed_at`,
   clears `error_message`.

A zero-TCS item (below the ₹50L threshold) writes no audit row; its
idempotency gate is the `PROCESSED` mark itself.

## Incident fixed incidentally

The pre-#35 route's TCS insert omitted `financial_quarter` and
`net_payout` — both `NOT NULL` without defaults in `tcs_remittance_log`.
The path had never executed (ENABLE_TCS gated OFF since birth), so it was
a latent runtime crash. `settle_payout_tcs` supplies both columns; the
route computes the statutory FY quarter (`Q1` = Apr–Jun … `Q4` = Jan–Mar).

## Operations runbook

**FAILED payout (3 strikes)** — investigate, then re-drive manually:

```sql
-- inspect
SELECT id, farmer_id, amount, retry_count, error_message, updated_at
FROM payouts WHERE status = 'FAILED';
-- re-drive after fixing the root cause
UPDATE payouts
SET status = 'PENDING', retry_count = 0, error_message = NULL
WHERE id = '<uuid>';
```

**Stuck PROCESSING** — the 5-minute lease self-heals; only investigate if
the same id re-appears across multiple cycles (a poison item repeatedly
crashing workers → it will reach FAILED on its own via the retry ceiling).

**Re-running the cron is always safe** — claim + settle are idempotent;
a manual re-invocation cannot double-deduct.

**Audit-row duplicates on legacy databases** — `ENABLE_TCS` has never been
on, so production should have zero `tcs_remittance_log` rows; the unique
index applies cleanly. If a non-prod database somehow has duplicates, the
dedupe query is documented in the migration header
(`20260911000000_async_payout_queue.sql` §5).

## Relationship to ENABLE_TCS (the architectural gate)

This merge is the precondition skeptic approval placed on #34/#35 before
`ENABLE_TCS` may ever be flipped to `true` (env, human-controlled,
`feature-flags.ts:39`). With the flag still OFF the route answers
`HELD_FOR_COMPLIANCE` and fires **zero** queue traffic (pinned by test).
Flipping the flag remains a human decision gated on legal sign-off — this
code only ensures that when it flips, the money path is exactly-once.

## Test map

| Layer | File | Pins |
|---|---|---|
| Route (MSW, real supabase client) | `apps/os-gateway/src/__tests__/payout/async-payout-route.test.ts` | flag gate, drain-until-null, replay counting, drain cap 50, claim fail-loud, retry PATCH shape, FAILED-at-3, lock TTL > 300s |
| DB tripwires (JAYEON_DATABASE_URL) | `.agents/evals/behavioral/tests/test_async_payout_queue.py` | T1 exactly-once crash/resume, T2 SKIP LOCKED disjointness, T3 retry ceiling, T4 stale reclaim + static migration/route shape |
| Eval anchor (updated) | `.agents/evals/behavioral/tests/test_L6_tcs_calculation.py` | turnover-advance invariant re-anchored to the settle RPC |
