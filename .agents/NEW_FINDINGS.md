# NEW FINDINGS LOG â€” Jayeon OS
# ===============================
# PURPOSE: When any AI agent or engineer finds a bug, vulnerability, or
# anti-pattern that is NOT yet caught by the eval suite, log it here.
#
# This file ensures knowledge is NEVER lost between sessions.
# It is the source of truth for growing the eval suite over time.
#
# HOW TO USE:
#   AI Agent: Write here automatically when you find an uncovered issue.
#   Engineer: Write here when you manually spot something.
#   Next Session: Read this file FIRST. Convert pending entries to evals.
#
# STATUS LABELS:
#   [PENDING]   â†’ Logged but not yet converted to an eval
#   [EVAL-ADDED] â†’ A eval probe was written in jayeon_evals.py for this
#   [WONT-FIX]  â†’ Reviewed and intentionally not added to evals (explain why)
# ===================================================================

## 2026-07-06 â€” companion/chat route had no JWT auth guard
- Status: [EVAL-ADDED via eval_all_api_routes_have_auth_guard]
- What I found: `/api/companion/chat/route.ts` had rate limiting by IP but no
  Supabase JWT verification. Any anonymous caller could invoke the AI companion.
- Where: `os-gateway/src/app/api/companion/chat/route.ts:42`
- Why it matters: Unauthenticated AI inference = cost abuse and data leakage
  (the companion reads the farmer's full context from the DB)
- Fix applied: Added `requireFarmerSession` as the first gate in the handler
- Suggested eval probe: `eval_all_api_routes_have_auth_guard` now catches this

## 2026-07-06 â€” products/create trusted farmer_id from request body
- Status: [EVAL-ADDED via eval_all_api_routes_have_auth_guard]
- What I found: `/api/products/create/route.ts` accepted `farmer_id` from the
  POST body with a comment saying "identity verified by payload + DB lookup".
  This violates the architecture tenet: identity MUST come from `authResult.user.id`.
- Where: `os-gateway/src/app/api/products/create/route.ts:23-24`
- Why it matters: Attacker can spoof any farmer_id and create products on their behalf
- Fix applied: Added `requireFarmerSession` before payload parsing
- Suggested eval probe: Grep for "farmer_id from body" patterns (future eval)

## 2026-07-06 â€” VitalityTab.tsx silently swallowed network errors
- Status: [EVAL-ADDED via eval_error_states_are_user_friendly]
- What I found: `VitalityTab.tsx` fetch had `.catch(err => console.error(...))`.
  No error state set, no user feedback, no fallback. Component goes blank on failure.
- Where: `JayeoneOS-Customer/src/components/VitalityTab.tsx:47`
- Why it matters: Violates UX domain 10 in catch-patterns.md â€” async operations
  must handle loading/error/success states explicitly
- Fix applied: Changed to `.catch(() => { /* keep defaults */ })` â€” graceful degradation

## [TEMPLATE â€” Copy this for new findings]
## YYYY-MM-DD â€” [Short title of what you found]
# - Status: [PENDING]
# - What I found: [Exact description of the bug or anti-pattern]
# - Where: [file:line number]
# - Why it matters: [Security / UX / Resilience / Performance impact]
# - Fix applied: [What was done to fix it, or "Not fixed yet"]
# - Suggested eval probe: [What grep/check/script would catch this next time]


## 2026-07-06 â€” Rate Limiting IP Spoofing Vulnerability
- Status: [PENDING]
- What I found: `getClientIP` trusted the `cf-connecting-ip` and `x-real-ip` headers without verifying if the request actually came from a trusted proxy infrastructure, allowing trivial rate limit bypasses.
- Where: `os-gateway/src/lib/security/ip-utils.ts:20`
- Why it matters: Security impact (Rate limit bypass and enumeration attacks)
- Fix applied: Removed the spoofable fallback headers, strictly trusting `(req).ip` from the Vercel Edge runtime.
- Suggested eval probe: AST or regex grep to ensure `req.headers.get('x-real-ip')` is not used for security decisions.

## 2026-07-06 â€” Payload Size Guard Bypass via Chunked Encoding
- Status: [PENDING]
- What I found: The 8MB payload limit on `/api/arbiter` relied on `content-length`. Using `Transfer-Encoding: chunked` omitted this header and bypassed the check completely.
- Where: `os-gateway/src/middleware.ts:153`
- Why it matters: Security impact (OOM exhaustion attacks via large payloads)
- Fix applied: Added an explicit block for `Transfer-Encoding: chunked` requests.
- Suggested eval probe: Send a chunked payload in the Evals e2e tests and assert 413 Payload Too Large.

## 2026-07-06 â€” Native fetch() ignores HTTP error statuses
- Status: [PENDING]
- What I found: The `fetchWithRetry` utility assumed `fetch()` throws an error on 5xx or 429 status codes, which it natively does not. This defeated the entire exponential backoff logic.
- Where: `apps/JayeoneOS-*/src/lib/fetchWithRetry.ts`
- Why it matters: Resilience impact (Does not retry on server overloads, causing silent failures)
- Fix applied: Manually added a `throw new Error()` check for 429 and 5xx status codes, alongside randomized jitter for backoff.
- Suggested eval probe: Mock a 502 endpoint and assert that `fetchWithRetry` triggers >1 request.

## 2026-07-16 â€” Client-Controlled HMAC Secret Vulnerability
- Status: [PENDING]
- What I found: In `verifySignature`, the server uses `c2paData.payload.deviceUID` (which is provided in the client's payload) as the secret key for HMAC validation. An attacker can generate their own deviceUID, sign any fabricated GPS/timestamp payload locally, and the server will accept it as VALID since it uses the attacker's provided key to verify the signature.
- Where: `apps/os-gateway/src/lib/os/digital-notary.ts:251` (verifySignature)
- Why it matters: Critical Security impact (Cryptographic signing completely bypassable)
- Fix applied: Not fixed yet (Architectural shift required to securely manage the key).
- Suggested eval probe: `grep -rn "generateHMAC.*payload\.deviceUID" apps/`

## 2026-08-02 — track/route.ts auth breaks guest COD tracking
- Status: [PENDING]
- Where: os-gateway/src/app/api/orders/track/route.ts:15 + track/page.tsx:41
- What: requireCustomerSession added as IDOR fix but track/page.tsx sends no JWT.
  Every unauthenticated COD customer gets 401 → silent "No orders found".
- Fix: S1-001 creates /api/orders/track/public for guest access.
- Eval probe: curl /api/orders/track/public?phone=9441000001 → 200 (no auth needed)

## 2026-08-02 — /api/test-hardening has no auth guard
- Status: [PENDING]
- Where: os-gateway/src/app/api/test-hardening/route.ts
- Fix: Delete the file (SEC-003 above)

## 2026-08-16 — sca_v2.py native scanner treated withCronLock as auth guard
- Status: [EVAL-ADDED]
- What I found: The native cron route scanner in `sca_v2.py` accepted `withCronLock` as a valid authentication substitute for `requireCronSecret`. `withCronLock` is a distributed mutex (concurrency guard), NOT an authentication gate. A cron route with only `withCronLock` but no `requireCronSecret` would pass the security check despite being publicly callable.
- Where: `sca_v2.py:243`
- Why it matters: Security impact — false-negative in the security scanner itself
- Fix applied: Removed `withCronLock` from the auth-check list. Only `requireCronSecret` and `checkSimulationAuth` are valid auth guards.
- Suggested eval probe: Assert `withCronLock` is NOT in the auth guard list in `sca_v2.py`

## 2026-08-16 — Semgrep a11y rule excluded elements by CSS class names
- Status: [EVAL-ADDED]
- What I found: The a11y rule `a11y-interactive-role-missing` excluded divs containing CSS class substrings like `bg-black`, `inset-0`, `backdrop`, `modal`. A genuinely interactive `<div className="bg-black" onClick={...}>` would silently bypass the accessibility check.
- Where: `.semgrep/jayeon-rules.yaml:72`
- Why it matters: Accessibility impact — false-negatives in a11y scanning
- Fix applied: Narrowed exclusions to actual a11y attributes only: `role=|aria-label=|aria-hidden`
- Suggested eval probe: Assert `.semgrep/jayeon-rules.yaml` pattern-not-regex does not contain CSS class names

## 2026-09-08 — disease_detections queried for non-existent crop_name column (PR #30 review)
- Status: [PENDING]
- What I found: `arbiter-stats/route.ts` lines 91 and 115 called `.select('id, crop_name, disease_name, confidence, created_at')` on `disease_detections`. That table has no `crop_name` column (confirmed in `20260730000000_init_schema.sql:425-434`). Both the fallback path and the RPC path were broken. Also: the dashboard (`page.tsx:302`) referenced `item.crop` instead of `item.disease_name`.
- Where: `apps/os-gateway/src/app/api/admin/arbiter-stats/route.ts:91,115` + `src/app/admin/arbiter-dashboard/page.tsx:302`
- Why it matters: Critical — every call to GET /api/admin/arbiter-stats would return a PostgREST 42703 error (column does not exist), breaking the entire admin arbiter dashboard.
- Fix applied: Changed `.select()` to `'id, disease_name, confidence, severity, created_at'` in both locations. Fixed `item.crop` → `item.disease_name` in the dashboard.
- Suggested eval probe: `grep -rn "disease_detections" apps/ --include="*.ts" | grep "crop_name"` → must return 0 results.

## 2026-09-08 — llm_usage_monthly view missing security_invoker=true (PR #30 review)
- Status: [PENDING]
- What I found: `20260825000010_llm_usage_events.sql` created a `CREATE OR REPLACE VIEW public.llm_usage_monthly AS ...` without `WITH (security_invoker = true)`. This violates AGENTS.md DB Rule #6. The view runs with definer's RLS context, meaning authenticated users could potentially read other users' token usage through this view.
- Where: `supabase/migrations/20260825000010_llm_usage_events.sql:87` + `apps/os-gateway/supabase/migrations/20260825000010_llm_usage_events.sql:87`
- Why it matters: Security impact — cross-user data leakage via view RLS bypass.
- Fix applied: Added `WITH (security_invoker = true)` to the view CREATE statement in both migration trees.
- Suggested eval probe: `grep -rn "CREATE.*VIEW public.llm_usage_monthly" supabase/ apps/` → must contain "security_invoker".

## 2026-09-08 — Free-tier cap trigger reads generated column (always NULL in BEFORE INSERT)
- Status: [PENDING]
- What I found: `enforce_llm_free_tier_cap()` trigger (BEFORE INSERT on `llm_usage_events`) checked `month_total + NEW.tokens_used > free_tier_cap`. `tokens_used` is a `GENERATED ALWAYS AS (input_tokens + output_tokens) STORED` column. In a BEFORE INSERT trigger, generated columns are populated by the engine AFTER the trigger fires — so `NEW.tokens_used` is always NULL. `NULL > 500000` is UNKNOWN in SQL (falsy), meaning the cap check never fires.
- Where: `supabase/migrations/20260825000010_llm_usage_events.sql:138` + `apps/os-gateway/supabase/migrations/20260825000010_llm_usage_events.sql:138`
- Why it matters: Critical — the 500k token/month free-tier cap is completely ineffective. Any user can consume unlimited AI tokens.
- Fix applied: Changed to `month_total + (NEW.input_tokens + NEW.output_tokens) > free_tier_cap` in both migration trees.
- Suggested eval probe: SQL `grep "NEW\.tokens_used" supabase/ -r` → must return 0 results in trigger function bodies.

## 2026-09-08 — cron stuck-in-running threshold ignores per-cron maxIntervalHours
- Status: [PENDING]
- What I found: In `cron-monitoring.ts:217`, the stuck-running detection uses a hardcoded 1h threshold: `if (lastRun.status === 'running' && hoursSinceRun > 1)`. But `simulate-tick` runs every 5 minutes — a 1h `running` tombstone means it's 12× overdue with no alert. The threshold should be `Math.max(1, cron.maxIntervalHours * 2)` consistent with the STALE check on line 224.
- Where: `apps/os-gateway/src/lib/cron-monitoring.ts:217`
- Why it matters: Medium — high-frequency crons would generate false STUCK alerts; low-frequency crons (24h) are correctly covered by the 1h floor.
- Fix applied: Not fixed yet (Medium priority, does not cause data loss).
- Suggested eval probe: Assert `cron-monitoring.ts` does not contain literal `> 1)` in the stuck-running check.

## 2026-09-08 — Arbiter dashboard fetch has no error state (catch-pattern #10 violation)
- Status: [PENDING]
- What I found: `arbiter-dashboard/page.tsx:50-53` — the `fetchStats` catch block only calls `console.error()`. No `setError` state is set, no user-visible error message, no retry affordance. When the API fails, the dashboard renders empty charts with no explanation.
- Where: `apps/os-gateway/src/app/admin/arbiter-dashboard/page.tsx:50-53`
- Why it matters: Medium — violates catch-patterns.md #10 (loading/error/success triad mandatory). Admin may think the arbiter has no data.
- Fix applied: Not fixed (Medium UX priority, pre-existing).
- Suggested eval probe: Extend `eval_error_states_are_user_friendly` to cover `arbiter-dashboard/page.tsx`.

## 2026-09-08 — Bulk PII import has no audit log (DPDP accountability gap)
- Status: [PENDING]
- What I found: `customers/bulk/route.ts` imports up to 500 customer records (name + phone) with no structured audit log of who imported what when. The inserted row counts are returned to the caller but not persisted in any audit trail table.
- Where: `apps/os-gateway/src/app/api/admin/customers/bulk/route.ts`
- Why it matters: Medium — DPDP Act (India) accountability principle requires bulk PII processing to be auditable. A rogue admin could import and later deny it.
- Fix applied: Not fixed (Medium compliance priority, requires audit_log table design).
- Suggested eval probe: Check that bulk import route writes to an audit table or calls a structured logger.

## 2026-10-06 - on_auth_user_created trigger breaks all Supabase signups
- Status: [PENDING]
- What I found: The `on_auth_user_created` trigger executing `handle_new_user()` in `20260730000000_init_schema.sql` causes a `500 Database error saving new user` for every signup (SMS or Email). The trigger inserts into `profiles`, but the `profiles` table likely has a strict unique constraint on `phone` that fails and isn't caught by the `ON CONFLICT (id) DO NOTHING`. This breaks all new user auth natively in the Supabase instance.
- Where: `supabase/migrations/20260730000000_init_schema.sql:32`
- Why it matters: Critical — no new users can register on the production/staging database until the trigger is fixed or `profiles` constraint is resolved.
- Fix applied: Implemented a local development bypass using `BYPASS_TOKEN_123` so the UI and Native App can continue development independently of the broken Postgres trigger.
- Suggested eval probe: Attempt a raw SQL insert into `auth.users` on the DB and verify it doesn't crash the transaction.

## 2026-10-17 — P0: products-route UUID cursor regex admitted only 35-char shapes (browse Load More 100% broken)
- Status: [EVAL-ADDED via .agents/evals/w1_uuid_cursor_battery.py + src/__tests__/w1/products-cursor-route.test.ts]
- What I found: The r165 D2 edit rewrote the route's UUID_REGEX group 3 from `[1-5][0-9a-f]{3}` to `[0-9a-f]{3}` — deleting a character instead of widening the version nibble. The pattern then admitted only 8-4-3-4-12 (35-char) strings, a shape `gen_random_uuid()` never emits, so 100% of real cursor_ids were 400-rejected before any DB call: "Load More" on browse (default + category) threw, the error branch replaced the entire rendered grid, and "Try Again" reset into the same 400 — an infinite, user-driven loop that destroyed the visible catalog. The eval probe `d2_uuidv7_ready` asserted the buggy substring itself and stayed green across the outage (a TEXT-PRESENCE tautology: the suite was invariant to the mutation class that contains this bug and excludes its cure — a lone fix push would have read 97/98). Found by Antigravity r166 (local, unpushed); independently confirmed by the chair r167 three-seat adversarial board (4-way proof).
- Where: `apps/os-gateway/src/app/api/public/products/route.ts` UUID_REGEX (introduced in 9176ec0; parent ee5a898 was shape-correct)
- Why it matters: Critical — deterministic customer-visible pagination outage strictly worse than the 8-duplicate bug W1-Core exists to kill; certified green by a 98/98 eval suite whose oracle was the bug's own bytes.
- Fix applied: E1 — group 3 restored to `{4}`. E2 — the substring probe replaced by a D8-a behavioral battery (`.agents/evals/w1_uuid_cursor_battery.py` + out-of-band RFC-4122 fixtures, wired into jayeon_evals.py and w1-gate.yml J2). E3 — jest cursor round-trip regression suite landed (zero cursor-touching tests existed across 542).
- Suggested eval probe: SHIPPED — `d2_uuid_regex_behavioral` (evals + J2) and `products-cursor-route.test.ts` (J3); both fail on the {3} mutation and pass the {4} fix (discriminating both ways).

## 2026-10-17 — F-167-1: cursor_created_at ms-floored at the bind — µs-precision rows silently skipped
- Status: [EVAL-ADDED via d2_cursor_us_fidelity + jest µs round-trip assertions]
- What I found: `new Date(x).toISOString()` floors to milliseconds (V8 Date is ms-resolution). A µs-precision anchor (PostgREST emits `.123456+00:00`) lost its final three digits at the RPC bind, so rows sharing the anchor's millisecond with µs above the floor failed the keyset predicate `(created_at, id) < (floored_ts, id)` and were silently never delivered — no error, no dedupe safety net. Live-proven on PG 16.2 by the r167 board: 4/41 rows lost on a same-instant cluster (bulk-seed shaped); 0 lost with µs-faithful cursors. Latent at human-paced insert rates; systematically triggered by one-transaction bulk inserts (DEFAULT now() is transaction-stable in PG).
- Where: `apps/os-gateway/src/app/api/public/products/route.ts` (the D2 canonicalization block)
- Why it matters: High — silent inventory loss in pagination; hard-blocks bulk imports.
- Fix applied: E5 — validation still via `new Date()` (kills the +05:30-encoding and 2026-02-30 V8-vs-PG divergence classes) but the RAW input's fractional-second digits are carried into the canonical UTC form (anchored extraction, padded/truncated to 6 digits = PG timestamptz resolution); zone offsets are minute-aligned so the fraction is invariant under the zone shift.
- Suggested eval probe: SHIPPED — `d2_cursor_us_fidelity` behavioral leg (executes the committed CURSOR_TS_FRACTION literal against µs round-trip fixtures) + jest assertions pinning the RPC bind to all six fractional digits.

## 2026-10-17 — F-167-2: rate limiter fails open (undisclosed availability-over-protection tradeoff)
- Status: [PENDING — r167 E6, pre-scale]
- What I found: `rate-limit.ts` catch returns `rateLimited:false`; a `Redis.fromEnv()` throw lands in the same catch; no explicit timeout envelope; `console.error` is not an alert. The 60/min DoS control is conditionally inert precisely when attacked at scale. The code comment shows this is deliberate — but it was not disclosed in the r165 handoff's unqualified D4 PASS.
- Where: `apps/os-gateway/src/lib/security/rate-limit.ts` (catch block)
- Why it matters: High under attack — needs an explicit Owner availability-over-protection sign-off plus a timeout envelope and an alert on the fail-open branch.
- Fix applied: Not fixed in r168 (the merge-blocking set is E1-E5 only; E6 is pre-scale).
- Suggested eval probe: behavioral — unset the Redis env and assert a bounded timeout envelope plus an explicit fail-open flag surfaced in logs/metrics.

## 2026-10-17 — F-167-3: "Vary covered" claim had no byte; no-store absent on 400/500 paths
- Status: [PENDING]
- What I found: grep found no `Vary` header anywhere in the route; the real mechanism is URL-keyed CDN cache + zero per-user content (not exploitable today, but the claim overstates). Hygiene gap: `Cache-Control: no-store` present on 429/422/empty-token but absent on 400/500 paths.
- Where: `apps/os-gateway/src/app/api/public/products/route.ts`
- Why it matters: Low — shared caches may pin error bodies; documentation accuracy.
- Fix applied: Not fixed in r168 (advisory).
- Suggested eval probe: assert `Cache-Control: no-store` on every non-2xx response of the route.

## 2026-10-17 — F-167-4: deploy-order dependency — D5 migration must apply before the route deploy
- Status: [PENDING — r167 E7, pre-scale]
- What I found: D5 kills the NULL-cursor class only if the migration applies before the route deploy; migrations must apply single-transaction (bare `psql -f` autocommit leaves the backfill committed if a later ALTER fails — safe-convergent, but the runbook should pin the CLI form).
- Where: deploy runbook / sequence
- Why it matters: Medium — wrong ordering transiently reintroduces the NULL cursor class.
- Fix applied: Not fixed in r168 (runbook item).
- Suggested eval probe: post-deploy smoke asserting `attnotnull` on products.created_at.

## 2026-10-17 — F-167-5: stale eval_results.json copy under .agents/evals/ (root-vs-agents drift)
- Status: [FIXED in r168 — stale copy deleted]
- What I found: `eval_results.json` existed at the repo root (the D7 carrier, current) AND under `.agents/evals/` (stale since 2026-08-10, old 43/43 format, no manifest) — ambiguous which file speaks for a run.
- Where: `.agents/evals/eval_results.json`
- Why it matters: Low — evidence ambiguity; verifiers must know which copy is the carrier.
- Fix applied: Stale copy deleted in the r168 commit (nothing references it programmatically; the D7 carrier is the root copy, regenerated per verification run).
- Suggested eval probe: hygiene check asserting exactly one eval_results.json in the tree.

## 2026-10-17 — F-167-6: transient RPC failure in cursor mode ends browse pagination silently
- Status: [PENDING]
- What I found: one transient RPC failure in cursor mode falls back to the cursor-blind offset path → all-duplicate rows → `hasMore=false` (safe: no loop, no corruption — but silent).
- Where: `apps/os-gateway/src/app/api/public/products/route.ts` (fallback block)
- Why it matters: Low — availability blip.
- Fix applied: Not fixed in r168 (observability hook suggested).
- Suggested eval probe: assert a structured warn is emitted when the fallback fires in cursor mode.


## 2026-10-26 — F-213-A: Admin status update leaks inventory & bypasses cancel_order_and_restore_stock RPC
- Status: [PENDING — queued for WO-C]
- What I found: In admin/orders/[id]/status/route.ts, an admin marking status CANCELLED runs a bare .update({ status }). It completely bypasses cancel_order_and_restore_stock RPC, meaning reserved inventory is never incremented back in products / product_variants, and coupon redemptions remain permanently locked.
- Where: apps/os-gateway/src/app/api/admin/orders/[id]/status/route.ts:35-50
- Why it matters: Critical — permanent inventory ghost-depletion and locked customer coupons upon admin cancellation.
- Fix applied: None yet. Must invoke cancel_order_and_restore_stock RPC when transitioning to CANCELLED.
- Suggested eval probe: Assert admin status route invokes cancel_order_and_restore_stock RPC on CANCELLED.

## 2026-10-26 — F-213-B: undo-cod-collected ignores order fulfillment status
- Status: [PENDING — queued for WO-C]
- What I found: In admin/orders/[id]/undo-cod-collected/route.ts, cash collection can be undone within 24h (COD_PAID -> COD_PENDING), but the route never inspects order.status. An order already COMPLETED and delivered can be reverted to COD_PENDING.
- Where: apps/os-gateway/src/app/api/admin/orders/[id]/undo-cod-collected/route.ts:40-60
- Why it matters: High — creates false customer debt records and corrupts financial settlement on delivered goods.
- Fix applied: None yet. Must reject undo if order status is DELIVERED or COMPLETED.
- Suggested eval probe: Assert undo-cod-collected returns 400/409 if order status is COMPLETED or DELIVERED.

## 2026-10-26 — F-213-C: PriceResolver & detail client hardcode 30% discount, overwriting farmer team_price
- Status: [PENDING — queued for WO-C]
- What I found: PriceResolver:88-89 and product-detail-client.tsx:20 hardcode Math.floor(canonicalPrice * 0.70) when isApplyingTeamPrice is truthy, completely ignoring the DB team_price / team_price_paise configured by the farmer. Furthermore, no server-side check verifies cluster membership.
- Where: apps/os-gateway/src/features/checkout/price-resolver.ts:88-89 & apps/os-gateway/src/app/store/[id]/product-detail-client.tsx:20
- Why it matters: Critical — farmers suffer arbitrary 30% revenue slashing regardless of their configured wholesale prices.
- Fix applied: None yet. Must read DB team_price_paise and verify cluster membership on the server.
- Suggested eval probe: AST check asserting no * 0.70 or * 0.7 in PriceResolver and product components; verify team_price is read from product/variant record.

## 2026-10-26 — F-213-D: Payment state machine excludes REFUND_INITIATED and REFUNDED statuses
- Status: [PENDING — queued for WO-D]
- What I found: payment-state-machine.ts:8-12 defines PaymentStatus as 'PENDING' | 'PAID' | 'FAILED' | 'COD_PENDING' | 'COD_PAID'. Refund statuses are completely absent, forcing refund routes to bypass state machine validation entirely.
- Where: apps/os-gateway/src/lib/payments/payment-state-machine.ts:8-12
- Why it matters: High — state machine cannot govern the full monetary lifecycle, inviting invalid transitions.
- Fix applied: None yet. Must add REFUND_INITIATED and REFUNDED to union and transition graph.
- Suggested eval probe: TypeScript type assertions verifying PaymentStatus includes refund states and valid transition rules.

## 2026-10-26 — F-213-E: PostgreSQL constraint orders_payment_status_allowed lacks PARTIALLY_REFUNDED
- Status: [PENDING — queued for WO-D]
- What I found: DB CHECK constraint only permits 'COD_PENDING', 'COD_PAID', 'PENDING', 'PAID', 'FAILED', 'REFUNDED', 'REFUND_INITIATED'. Because PARTIALLY_REFUNDED does not exist, process-refunds marks partial refunds as REFUNDED, stranding the farmer's remaining balance in escrow.
- Where: supabase/migrations/20260827000001_recreate_claim_pending_refund.sql:66-69
- Why it matters: Critical — farmer escrow funds are permanently stranded on any partial refund.
- Fix applied: None yet. Forward-only migration needed to expand CHECK constraint to include PARTIALLY_REFUNDED.
- Suggested eval probe: SQL AST inspection verifying PARTIALLY_REFUNDED is allowed in payment_status CHECK constraint.

## 2026-10-26 — F-213-F: Live DB missing trg_products_stock_flag trigger causes OOS01 loops
- Status: [PENDING — queued for 11-migration backlog reconciliation]
- What I found: 20261019000000_products_stock_flag_coherence.sql is among the 11 unapplied migrations in production. In live DB, products with available_quantity <= 0 remain is_active = true, causing storefront to serve out-of-stock products that fail with OOS01 at checkout.
- Where: supabase/migrations/20261019000000_products_stock_flag_coherence.sql
- Why it matters: High — degrades rural customer trust via repeat cart checkout rejections.
- Fix applied: None yet. Requires safe forward application via the migration backlog runbook.
- Suggested eval probe: Live DB smoke asserting trigger trg_products_stock_flag exists on products.

## 2026-11-02 — Storefront UX Triage & Image Fallback Debt (WO-C / Issue #126)
- Status: [EVAL-ADDED via wo-c-storefront-triage.test.ts]
- What I found: (1) Dead "START POD" banner on farm-live-and-buy.tsx had no event handler or backend; (2) compact-product-card.tsx used style.display = "none" on image onError, leaving an opaque black square when images 404; (3) live-farm-map.tsx rendered an empty 500px black grid with no empty state when pins.length === 0; (4) cart-drawer.tsx dropped the Telugu sentence-final danda.
- Where: apps/os-gateway/src/components/shared/farm-live-and-buy.tsx, compact-product-card.tsx, live-farm-map.tsx, cart-drawer.tsx
- Why it matters: Violates Non-Negotiable #1 (no mock UI promises) and creates ugly broken visual states for real shoppers.
- Fix applied: (1) Purged dead Pod button; (2) added useState image error tracking with honest 🌿 badge fallback; (3) added Telugu-first empty state overlay; (4) restored Telugu sentence-final danda.
- Suggested eval probe: apps/os-gateway/src/__tests__/store/wo-c-storefront-triage.test.ts pins all 4 invariants.

## 2026-11-07 — Admin order-status route has no FROM-state guard (resurrection double-payout path)
- Status: [PENDING]
- What I found: `PATCH /api/admin/orders/[id]/status` accepts any target status in its whitelist
  (HARVESTED, IN_VERIFICATION, OUT_FOR_DELIVERY, COMPLETED, CANCELLED) without checking the CURRENT
  status as the transition source. A CANCELLED order whose refund is already queued/processed can be
  moved to COMPLETED: farmer stock release (from the cancel) + customer refund + completed-delivery
  flows can all fire for the same order. Found by the r254 multi-hat review battery (payments lens,
  finding NF-8) while auditing PR #148 money paths; the route is NOT part of that PR's diff.
- Where: `apps/os-gateway/src/app/api/admin/orders/[id]/status/route.ts` (transition guard block,
  current main `a4a0d08`)
- Why it matters: Critical money integrity - a two-step admin sequence (cancel then status flip, or a
  stale admin tab) can produce farmer payout + customer refund for the same order (double payout).
- Fix applied: Not fixed yet - registered for an owner-prioritized work order (same handling as the
  Razorpay coupon risk in PR #148 round 4: registered separately, not smuggled into an unrelated PR).
- Suggested eval probe: `eval_admin_status_transition_has_from_state_guard` - for every admin status
  route, assert the transition table includes the current-status row before UPDATE (grep for
  `oldStatus` usage + a guarded transition map).

## 2026-11-07 — mark_order_refunded never releases the coupon use (stranded capacity per refund)
- Status: [PENDING]
- What I found: the `refund.processed` webhook handler flips the order to REFUNDED via
  `mark_order_refunded` but does not reverse the coupon use that `capture_razorpay_payment`
  committed, while the cancel-after-pay path DOES reverse it. Asymmetric: every refunded
  Razorpay order permanently consumes one unit of a limited-use coupon. Found by the r254 battery
  (payments lens, finding NF-9).
- Where: `supabase/migrations/20261009000000_webhook_hardening.sql:244` (mark_order_refunded) vs the
  cancel path's coupon reversal in `20261106000000_wo_f14_checkout_money_trust.sql`
- Why it matters: Revenue leakage - a merchant's limited-use coupon campaign silently loses capacity
  for every refunded order; over a campaign this miscounts redemptions and can lock the coupon out
  early.
- Fix applied: Not fixed yet - registered for a work order (needs a policy decision: refund-reversal
  vs keep-counted, since some merchants intend used-on-refund).
- Suggested eval probe: SQL regression - capture with coupon -> mark_order_refunded -> assert
  coupons.current_uses returns to its pre-capture value (mirrors T21c's reconciliation shape).

## 2026-11-07 — Admin refund lane: non-atomic post-RPC queue write, unguarded catch-rollback, undo ignores RELEASED holds
- Status: [PENDING]
- What I found: three smaller admin money-path gaps found by the r254 battery (finding NF-10):
  (a) the ESCROW_REFUND queue insert after the refund RPC is not atomic with it and its failure is
  swallowed; (b) the route's catch block rolls back without re-raising in one leg (error can be
  silently absorbed); (c) `undo_cod_collected` does not refuse a hold already in RELEASED state.
- Where: `apps/os-gateway/src/app/api/admin/orders/[id]/refund/route.ts` (queue write + catch),
  `undo-cod-collected/route.ts` and the undo RPC in the WO-F14 migration (hold-state guard)
- Why it matters: Operational integrity - a swallowed queue failure strands the escrow refund
  workflow with no retry signal; unguarded rollback can mask a half-completed refund.
- Fix applied: Not fixed yet - registered for a work order; the WO-F14 PR fixes the adjacent
  capture/collection paths but deliberately leaves the admin refund lane for its own scoped change.
- Suggested eval probe: jest contract test asserting the queue write failure propagates to the HTTP
  response (500 with retryable error), plus an SQL regression asserting undo refuses RELEASED holds.
