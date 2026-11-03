# Escrow Release to Payout — D-1/D-2 Business Rules (issue #32)

> Status: implemented on `feat/release-escrow`. Approved spec: issue #32
> decisions comment 5633911851 (skeptic turn 5638861224 — all PASS,
> Q-1..Q-4 defaults confirmed). This file is the ops-facing companion:
> when money leaves escrow, who approves what, and how to drive it.

## The two business rules

**D-1 — Timing: "COMPLETED + 48 hours."** Funds leave escrow 48 hours
after the order reaches terminal `COMPLETED` state, unless an active
dispute holds them. This repo has no `DELIVERED` order state — it was
deliberately removed (`admin/orders/[id]/status/route.ts` enforces
`COMPLETED`), so D-1 anchors to the existing terminal state (P11: boring
wins). The clock is `orders.completed_at`, written by a trigger on the
`COMPLETED` transition (any writer: admin dashboard, ambassador
dashboard, future RPCs; forward-only — an existing stamp is never
overwritten).

**D-2 — Automation: "Risk-Gated."** Released payouts enter the queue as:

| Condition | Entry status | Who moves it next |
|---|---|---|
| amount < threshold AND farmer established | `PENDING` | the PR #37 drain queue, automatically |
| amount ≥ threshold OR farmer new (< 3 completed paid orders) | `HELD_FOR_REVIEW` | an admin, via `POST /api/admin/payouts/{id}/review` |

- Threshold: env `PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE`, default
  `10000000` (1e7 paise = ₹1,00,000). The boundary is conservative:
  exactly-at-threshold reviews.
- "Established" = ≥ 3 distinct completed paid orders containing the
  farmer's items (the order being released counts).
- Admin review: `approve` → `PENDING` (drain picks it up); `reject` →
  `FAILED` terminal with the decision in `error_message` (a re-drive is
  a NEW payout row). Transition-guarded — concurrent changes 409.

## Ledger semantics (what "moves the funds" means here)

This is a **ledger transition**, not a bank movement: one
`escrow_ledger` row per order marked `RELEASED` (plus the capture-time
`ESCROW_HOLD` row flipped `PENDING → RELEASED`), and one `payouts` row
per farmer per order inserted as `PENDING`/`HELD_FOR_REVIEW`. C-5
remains true: zero Razorpay payout/transfer API calls anywhere; the
buyer's money never leaves the platform's Razorpay account. The final
money gate is unchanged — `ENABLE_TCS` (HELD_FOR_COMPLIANCE) downstream
in the drain (`docs/payout/async-payout.md` §ENABLE_TCS).

Amounts are aggregated per farmer from `order_items × price_locked`
(ROUND once per farmer — `quantity` is NUMERIC(10,2), `payouts.amount`
is BIGINT paise). `order_items` is the system of record; hold rows are
the capture-time audit trail. `farmer_tip` is NOT allocated in v1 (Q-1:
no invented split rule — it stays in the escrow row's metadata).

## The release machinery

| Piece | What it does |
|---|---|
| `orders.completed_at` + trigger | D-1 clock; legacy rows backfilled from `updated_at` (approximation, runs once) |
| `payouts.order_id` + partial `UNIQUE(order_id, farmer_id)` | release idempotency key — composite because one order spans multiple farmers |
| `payouts_status_allowed` + `HELD_FOR_REVIEW` | D-2 vocabulary extension |
| `uq_escrow_release_per_order` | partial unique on `escrow_ledger(order_id) WHERE type='ESCROW_RELEASE'` — DB-layer double-release backstop |
| `find_releaseable_orders(limit)` | scan RPC: `COMPLETED` + 48h + `PAID` + no active dispute + not yet released |
| `release_escrow_for_order(order_id, threshold)` | one transaction: guards rechecked under `FOR UPDATE`, per-farmer aggregation, D-2 gate, payouts inserts, `ESCROW_RELEASE` audit row, hold-row flip (also on the replay path — out-of-order webhook retries get repaired) |
| `mark_holds_of_refunded_orders()` | housekeeping: refunded orders' hold rows → `REFUNDED` |

All three RPCs: `SECURITY DEFINER`, `REVOKE … FROM PUBLIC, anon`,
granted to `service_role` ONLY.

### Dispute semantics

Release is held while a dispute is `pending | under_investigation |
escalated`. `resolved_rejected` → release resumes on the next scan (the
48h gate has already passed — no extra timer). `resolved_refunded` →
excluded via `payment_status='REFUNDED'`, and the hold row flips to
`REFUNDED` by housekeeping.

## Operations runbook

- **Cron**: `GET/POST /api/cron/release-escrow` (cron secret + lock,
  TTL 120s, cap 50 orders/pass). Response: `status`
  (`success|partial|idle|LOCKED`), `released[]`, `failed[]` (per-order
  RPC errors — isolated, retried naturally next pass),
  `holds_marked_refunded`.
- **A release is refused with a reason** (`dispute_window_open`,
  `active_dispute`, `payment_status_not_releasable` (formerly `payment_status_not_paid`), `order_not_completed`,
  `no_farmer_items`) — refusals are not errors; the order re-enters the
  scan pool when its blocker clears.
- **Fail-loud**: a dropped scan RPC returns 500 (Round-10 F1 lesson) —
  never a false-green "nothing to do".
- **Admin queue**: list `payouts WHERE status='HELD_FOR_REVIEW'`, then
  act via the review route. The route is transition-guarded; a
  double-click or concurrent review yields 409, never a double
  transition.

## Two write-path defects fixed en route (same PR, skeptic-sanctioned)

1. **Refund unit bug** (`process-refunds/route.ts`): `job.amount * 100`
   treated `escrow_ledger.amount` as rupees, but both writers store
   paise — every real refund was attempted at 100× the captured amount,
   guaranteed Razorpay rejection, silent `FAILED`-at-3 since inception.
   One-line fix; pinned both sides in Jest
   (`refund-unit-pin.test.ts`).
2. **Webhook phantom hold writes** (F-1, comment 5641607859): the
   `payment.captured` block inserted into `wallet_ledgers` with columns
   that do not exist on that table and ignored the error — a silent
   no-op since inception. Now writes one `escrow_ledger` `ESCROW_HOLD`
   row per order (metadata: `farmer_breakdown`, `farmer_tip`,
   informational `scheduled_release_at`), loud on failure, gated on
   existing hold/release rows.

## Test map

- Jest route pins: `__tests__/payout/release-escrow-route.test.ts` (9),
  `__tests__/payout/admin-payout-review.test.ts` (9),
  `__tests__/payout/refund-unit-pin.test.ts` (5), updated
  `__tests__/webhook.test.ts` (escrow_ledger contract).
- Behavioral tripwires: `.agents/evals/behavioral/tests/test_release_escrow.py`
  — static shape/wiring/regression pins (always run) + live-DB T1-T4
  (48h window + D-2 split, double-fire idempotency, dispute
  hold/resume + repair, threshold boundary).
- Full-chain live verification: embedded Postgres 18.4, 51-migration
  chain, re-apply idempotent, all object checks green.
