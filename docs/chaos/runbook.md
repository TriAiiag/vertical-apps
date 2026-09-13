# Operational Runbook — Breaker-Trip & Money-Route Degradation Incidents

> GAP-4 discharge (skeptic r3 on #34): the ops runbook joins the Phase-1
> pathspecs. Structure follows `docs/compliance/breach-runbook.md`.

## When this runbook fires

- Sentry alert on repeated money-route failures (alert sources below)
- A breaker is OPEN (`razorpay` or `supabase-rpc-money` policy) in enforce mode
- Farmers reporting "payout queued" / checkout unavailable during a
  payment-provider incident

## 1. Alert routing (already-wired hooks)

| Signal | Hook (in repo today) | Route |
|---|---|---|
| Unhandled route errors | `@sentry/nextjs` — `sentry.{client,edge,server}.config.ts` | Sentry → on-call |
| Cron cycle failures | `withCronMonitoring` (cron_runs rows, status='failed', 500 semantics) | Sentry cron integration |
| DLQ growth | `/api/cron/dlq-monitor` (hourly, alert_active in body) | Sentry + ops dashboard |
| Refund/payout job failures | `retry_count` → `FAILED` transitions in `escrow_ledger` / `payouts` | PostHog events (money crons) |

## 2. Immediate triage (first 10 minutes)

1. **Confirm which policy is open.** In enforce mode the breaker logs
   `🚨 [Circuit Breaker] OPENED!` (from `src/lib/circuit-breaker.ts` events).
2. **Check the provider, not the code.** A tripped breaker on `razorpay`
   usually means Razorpay is degraded (status page) — the system is behaving
   as designed: failing fast + queueing to FAILED/DLQ instead of hanging.
3. **Do NOT force-close the breaker to "restore service".** Half-open probing
   (`RAZORPAY_BREAKER_RESET_MS`, default 30 s) recovers automatically when
   the provider heals. Forcing traffic into a dead provider recreates the
   hanging-invocation outage this layer exists to prevent.

## 3. Manual overrides

| Action | How | Risk |
|---|---|---|
| Global breaker bypass (emergency) | Set `MONEY_ROUTE_RESILIENCE_MODE=report-only` + redeploy | Removes hang protection; use only if the breaker itself is misbehaving |
| Retune thresholds live | Set `*_BREAKER_TIMEOUT_MS` / `_VOLUME_THRESHOLD` / `_ERROR_PCT` / `_RESET_MS` env + redeploy | Thresholds without a fresh baseline (see breaker-thresholds.md) |
| Reset a stuck warm instance | Redeploy (cold start resets breaker state to CLOSED) | None — state is per-instance by design |
| Harvest current Phase-0 baseline | `curl -s -H "Authorization: Bearer $CRON_SECRET" <site>/api/chaos/baseline` | Read-only, no risk — but PER-WARM-INSTANCE: fan the call across warm instances and aggregate for a fleet view; see breaker-thresholds.md's re-baseline procedure |

## 4. DLQ drain procedures

**Webhook DLQ (`webhook_dead_letter` table):**
1. `SELECT event_id, event_type, error_message, created_at FROM webhook_dead_letter ORDER BY created_at DESC;`
2. For each entry: fix the underlying cause, then re-drive by replaying the
   payload against `/api/orders/webhook` with a fresh valid signature
   (idempotency via `webhook_events` makes replays safe — duplicates skip).
3. Delete drained rows.

**Refund jobs (escrow_ledger `FAILED`, retry_count ≥ 3):**
1. `SELECT id, order_id, error_log, retry_count FROM escrow_ledger WHERE type='ESCROW_REFUND' AND status='FAILED';`
2. After root-cause fix: `UPDATE escrow_ledger SET status='PENDING', retry_count=0 WHERE id IN (...);`
   — the `process-refunds` cron re-claims them; the notes-based idempotency
   (`refund_<order_id>_<paymentId>`) prevents double refunds on replay.

**Payouts (`payouts` table `FAILED`):** same pattern; note `ENABLE_TCS` must
be on for the payout cron to process — see #35 before any re-drive.

## 5. Post-incident review (PIR template)

- Window, duration, which policy, what the provider outage was
- Fail-fast observed? (compare wall-clock of failed calls vs. timeout)
- Anything land in DLQ that shouldn't have? False-positive trips?
- Threshold adjustment needed → file it against `breaker-thresholds.md`
  (with data, per the re-baselining rule)
- Was the 3 AM no-human-intervention property preserved? (it should be —
  half-open recovery is automatic)
