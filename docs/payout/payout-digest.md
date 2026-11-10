# Payout Digest (A1) — daily WhatsApp escrow-release digest

> Debate-approved design A′ (issue #55, 3-round adversarial debate, skeptic
> ACCEPT 2026-09-15). Implementer: SUPER Z / GLM. This runbook is the ops
> companion to `apps/os-gateway/src/app/api/cron/payout-digest/route.ts` and
> the `20260915000000/…0001` migrations.

## What it does

One WhatsApp message per farmer per day, aggregating all of that farmer's
escrow releases that have not yet been communicated. Message count is
bounded by farmer count, never by order count — the wallet-drain answer to
the skeptic's standing objection. The message rides the pre-approved Meta
template `escrow_release_digest` (utility category, Telugu body; parameters:
`{{1}}` = rupee total, `{{2}}` = order count; first template line is
neutral — no amount on WhatsApp previews).

## State machine (per farmer-day)

1. **Claim** — `claim_payout_digest_batch(digest_date, cold_start, limit)`
   atomically selects eligible farmers and inserts (or takes over) their
   `payout_digest_log` row: `UNIQUE(farmer_id, digest_date)`, `attempts`
   starts at 1, `covered_payout_ids` frozen at claim time.
2. **Send** — the route sends the template message per farmer; one farmer's
   failure never stops the pass.
3. **Mark** — `mark_payout_digest_sent` flips `sent_at` (idempotent,
   only-if-unsent). A sent row covers exactly its frozen `covered_payout_ids`.

**Eligibility** (selection is window-free by design): `status IN
('PENDING','PROCESSED')` AND `created_at > DIGEST_COLD_START_UTC` AND not
covered by any SENT digest AND farmer not opted out
(`farmers.payout_digest_opt_out IS NOT TRUE`). Totals aggregate
`COALESCE(net_amount, amount)` — PENDING rows carry NULL net until TCS
settlement; the message says "payout processing continues", never "paid".

## Failure semantics (the invariants ops relies on)

- **Crash between claim and mark**: row keeps `sent_at NULL` → covers
  nothing → the payouts re-enter the next run. At-least-once, delay-not-loss.
- **Same-day re-run**: takes over an unsent row while `attempts < 3`
  (takeover refreshes the claim snapshot). A sent row can never re-claim.
  `attempts ≥ 3` = tombstone for that farmer-day; tomorrow is a fresh row.
- **No DELETE anywhere** (forward-only). The log doubles as the audit trail:
  what the farmer was told (`covered_payout_ids`) and when (`sent_at`).
- **Duplicate window**: if the lock TTL (300s) is overrun and a second
  runner takes over mid-loop, a farmer may receive one rare duplicate
  message. Accepted by the debate (at-least-once for money communication).
- **Batch cap 100/run** ordered by oldest uncovered payout (ties broken
  deterministically by farmer_id — the concurrent lock-order guard from
  the PR #62 review): a capped pass is a checkpoint — the tail is first
  in line tomorrow.

## Activation (gate-0, issue #53)

Dormant by design until the owner sets `WHATSAPP_CLOUD_TOKEN` +
`WHATSAPP_PHONE_NUMBER_ID` (same two env vars as the order-confirm
bedrock) **and** approves the `escrow_release_digest` template in the Meta
console. Dormant runs claim nothing and burn no attempts — they return
`{"status":"dormant"}` and still record `cron_runs` rows, so the health
check sees a live cron. `DIGEST_COLD_START_UTC` (route constant) bounds
day-one: payouts created before it are never digested; adjust only
FORWARD if activation slips.

## Scheduling & monitoring

- Lane: daily **13:00 UTC = 18:30 IST** in `.github/workflows/cron-scheduler.yml`
  (`digest` lane; manual dispatch: lane input `digest` or `all`).
- Route wrapped in `withCronMonitoring` (cron_runs rows + Sentry) with
  `withCronLock("cron:payout-digest", 300)` inside.
- Health check: `checkCronHealth` expects `payout-digest` within 48h
  (daily cadence, 2× threshold).
- Response codes: 200 success/idle/dormant/LOCKED · 207 partial (some
  farmers' sends refused — retried by the daily lane via attempts/takeover)
  · 500 claim RPC dropped (fail-loud; check Supabase + the
  `supabase-rpc-money` circuit breaker).

## Known limits (disclosed in the PR, quoted here for ops)

- ~~`withCronLock` returns the same null for "concurrent run" and "Redis
  down"~~ — FIXED by WO-CRON-TRUTH-001 (#158): the lock now returns a
  `CronLockOutcome` union (completed / completed-release-uncertain /
  skipped-lock-busy / acquire-failed / handler-failed). A Redis acquire
  outage now surfaces as HTTP 500 + a `failed` cron_runs row (Sentry
  capture); a lock-busy skip is HTTP 207 + a `partial` row with
  `metadata.outcome = skipped_lock_busy`; a handler failure keeps its
  original error. See `src/lib/cron/with-cron-lock.ts`.
- No Meta message-id capture yet — a delivery dispute has only `sent_at`.
- Farmers with permanently bad phone numbers consume a batch slot every
  day (fresh row, fresh attempts) — watch `failed[]` in the response body
  and fix the phone numbers.
- Rounding is `Math.round` paise→rupees (house precedent) — may overstate
  by ≤50p vs truncation.
