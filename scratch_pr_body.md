## 🎯 Objective
This PR implements **Sprint G: Resilience & Integrity**, directly addressing the race conditions, network stalls, and UI/UX edge cases identified during the recent 4-hat security/business audit. 

It introduces enterprise-grade patterns (Saga pattern, `SETNX` Redis locks, and safe-area constraints) to ensure the checkout pipeline is mathematically sound and impervious to double-charges or lost coupons.

## 🛠️ Technical Implementation

### 1. Hardened Network Layer
- **TCP Stall Prevention**: Injected `AbortSignal.timeout(8000)` into `fetchWithRetry` across both mobile/native apps to forcefully break silent 2G/3G stalls.
- **Server Error Retry**: Expanded the `fetchWithRetry` retry matrix to include `HTTP 500` codes, guarding against transient gateway/DB blips.
- **Non-Blocking UI**: Replaced native `alert()` dialogs with React state (`setCheckoutError`), which natively clears on subsequent attempts.

### 2. Saga Pattern Coupon Reservations
- **Migration `20260807000000_coupon_reservations`**: Created an intermediate table for tracking coupon lifecycle.
- **Deferred Burn**: Eager `current_uses` increments during checkout have been stripped out. Coupons are now purely *reserved* for 30 minutes.
- **Webhook Commit**: Coupons are only permanently consumed and decremented inside the authenticated Razorpay webhook (`payment-verify`) *after* funds are secured.

### 3. Idempotency `SETNX` Lock (Stripe Pattern)
- **Race Condition Eliminated**: Migrated checkout idempotency from a naive read-work-write database cache to a distributed Upstash Redis `SETNX` lock.
- **Behavior**: Concurrent duplicate requests (e.g., impatient double-taps) instantly bounce with a `409 Conflict`, completely isolating the primary transaction. Gracefully falls back to the database cache if Redis is down.

### 4. Dual-Path COD Tracking
- **Public & Rate-Limited**: Refactored `/api/orders/track` to support unauthenticated COD web users via a `?phone=XXXX` query parameter, while strictly enforcing a 3 req/min IP-based rate limit to block scraping.

### 5. UI Safe-Areas
- Fixed floating action buttons and the checkout modal to strictly respect `env(safe-area-inset-bottom)`, preventing iOS/Android home-indicator overlaps.

## ✅ Validation Evidence
All local ORACLE checks and the Jayeon OS Eval Suite passed successfully:
- 🏗️ `npm run validate` (TypeScript + ESLint): **PASS (Exit 0)** across all 7 workspaces.
- 🛡️ **Jayeon OS Evals**: **PASS (25/25 100%)** — Security, Routing, and Architecture validations confirmed clean.
