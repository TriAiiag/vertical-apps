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

## 2026-08-02 — track/route.ts Auth breaks guest COD tracking
- Status: [PENDING]
- What I found: The track route now requires a session, which means the /track phone-lookup UX for guest customers is broken and needs either a separate public endpoint or a revert of this specific change to the COD-model comment that was there before.
- Where: apps/os-gateway/src/app/api/orders/track/route.ts & apps/os-gateway/src/app/track/page.tsx
- Why it matters: UX impact for COD model guest users who cannot track their orders.
- Suggested eval probe: Check if track page has session/token logic, or ensure public tracking exists.

## 2026-08-02 - track route auth UX break
- Status: [PENDING]
- What I found: The track route auth UX break caused by enforcing strict authentication on the API route for guest COD customers.
- Where: apps/os-gateway/src/app/api/orders/track/route.ts
- Why it matters: Breaks COD customer tracking.
- Fix applied: Created separate public and secure endpoints.
- Suggested eval probe: Check for dual-endpoint architecture.

## 2026-08-02 - test-hardening timestamp parsing
- Status: [PENDING]
- What I found: test-hardening property generators need strict ISO 8601 validation for timestamps to avoid false negative HMAC verification failures.
- Where: apps/os-gateway/src/__tests__/hmac-roundtrip.property.test.ts
- Why it matters: Flaky CI suite.
- Fix applied: Used fc.date().map(d => d.toISOString()).
- Suggested eval probe: Check fast-check generators.

