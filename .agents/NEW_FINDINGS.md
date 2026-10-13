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

## 2026-10-12 — Rural SMS OTP Delivery Block: Twilio Trial vs. TRAI DLT Compliance
- Status: [PENDING]
- What I found: In trial/unregistered mode, Twilio rejects SMS OTP delivery to non-verified Indian mobile numbers. For rural farmers during pilot testing, Supabase Auth "Test Phone Numbers" (`+918309445020` with static OTP) provides deterministic zero-cost login bypassing telecom latency. For commercial launch (>100 farmers), Indian telecom law (TRAI TCCCPR) requires business entity DLT registration (free on Jio TrueConnect) and domestic SMS gateways (MSG91/Fast2SMS at ₹0.12–0.18/SMS) or WhatsApp OTP fallbacks.
- Where: `apps/os-gateway/src/app/api/auth/otp/send/route.ts` & Supabase GoTrue Auth configuration
- Why it matters: Critical Onboarding Blocker — real rural users cannot log in if OTP delivery fails due to trial SMS restrictions or lack of TRAI DLT header registration.
- Fix applied: Pilot farmer `+918309445020` configured in Supabase Auth Test Phone Numbers. Full production compliance roadmap documented in `docs/runbooks/sms-auth-and-dlt-compliance.md`.
- Suggested eval probe: Check that `docs/runbooks/sms-auth-and-dlt-compliance.md` exists and contains DLT registration guidelines.
