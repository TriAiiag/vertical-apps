# Jayeon OS: Multi-Domain Catch-Patterns & Production Checklist

Whenever modifying code in Jayeon OS, AI agents and engineers MUST check changes against these domain-specific anti-patterns and rules.

## 1. Privacy & GDPR / PII Protection
- **NEVER** store unencrypted PII (phone numbers, names, addresses, tokens) in `localStorage` or `sessionStorage` without expiration/TTL or encryption.
- **Rule:** Use secure HTTP-only cookies or ephemeral in-memory state for user credentials. If local caching is required for offline resilience, ensure data is anonymized or encrypted with an app-scoped key.
- **Check:** Search for `localStorage.getItem` or `localStorage.setItem` in modified files.

## 2. Accessibility (a11y)
- **NEVER** create interactive elements (icons, clickable divs, custom tabs) without accessibility labels.
- **Rule:** Every button or clickable icon MUST have an explicit `aria-label`, `role="button"`, and keyboard navigation support (`tabIndex={0}`, `onKeyDown`).
- **Check:** Ensure all `<Icon ... />` or `<div onClick=...>` elements have proper accessibility tags.

## 3. Observability & Telemetry
- **NEVER** swallow errors or only log them to `console.error` in critical user flows (checkout, auth, vitality tracking).
- **Rule:** Critical failures must be reported to the centralized telemetry/audit log (e.g., via gateway error reporting endpoints or structured logger).
- **Check:** Verify `catch (e)` blocks in async hooks and API routes report failures rather than silently ignoring them.

## 4. Resilience & Offline Readiness
- **NEVER** assume a stable high-speed internet connection. Jayeon OS operates in rural agricultural clusters (2G/3G edge environments).
- **Rule:** All network requests must implement timeout handling, retry logic with exponential backoff, and graceful fallback UI ("Offline Mode" or cached data).
- **Check:** Ensure network calls in hooks (`useCustomerApp`, `useArbiterClient`) handle connection loss without crashing the UI.

## 5. Security & Secret Isolation
- **NEVER** reuse internal system secrets across different trust boundaries.
- **Rule:** Environment variables like `CRON_SECRET` must ONLY be used for cron endpoints. Do not use them as generic authorization headers for standard logging or administrative API calls.
- **Check:** Verify custom headers (e.g., `x-system-secret`, `Authorization`) match the intended role boundary.

## 6. Internationalization (i18n) & Localization
- **NEVER** hardcode regional cluster names, currency symbols, or date formats if the component is meant for global/multi-cluster reuse.
- **Rule:** Use localized formatters (`Intl.NumberFormat`, `Intl.DateTimeFormat`) and configuration-driven cluster naming.
- **Check:** Search for hardcoded strings like `"₹"`, `"Narpala Cluster"`, or fixed English-only status labels in generic components.

## 7. Zero-Trust API Alignment
- **NEVER** whitelist API endpoints in middleware unless they are strictly public (e.g., login/otp sending, public product catalogs).
- **Rule:** Every transactional endpoint (`/api/orders/*`, `/api/arbiter/*`, `/api/admin/*`) MUST require JWT Bearer verification both at the middleware route guard level AND inside the route handler.
- **Check:** Verify middleware matchers and route handler `requireSession` functions match 1:1.

## 8. Verification Anti-Patterns (AI Agent Behaviour)
- **NEVER** mark a task `[x]` in `task.md` based on self-belief. A task is complete only when evidence is produced.
- **Rule:** Every task completion requires ONE of: (a) `view_file` showing the changed lines, (b) oracle output (SCA scanner, `tsc --noEmit`, grep) proving the fix is in place.
- **Check:** Before marking done, ask: "Can I show a machine-readable output that proves this is fixed?" If no, do not mark done.

## 9. Prior Session Trust (Cross-Session Continuity)
- **NEVER** trust a handover summary or checkpoint message as proof that a prior fix is in place.
- **Rule:** At the start of every session, treat all prior claims as UNVERIFIED. If the plan says "Task X was completed last session," read the actual file at that line number to confirm before skipping it.
- **Check:** Run the SCA scanner at the START of each session to establish the real current state, not the claimed state.

## 10. UX / State Management
- **NEVER** show a loading spinner that never resolves, an empty screen with no feedback, or a crash on network failure.
- **Rule:** Every async operation (data fetch, form submit, auth check) MUST have three explicitly handled states: `loading` (spinner/skeleton), `error` (human-readable message with retry action), `success` (data rendered).
- **Check:** Search modified components for `setLoading`, `setError`, and `setData` — all three must be present in any component that makes a network call. A component with `setLoading` but no `setError` is incomplete.

## 11. Auth State Visibility
- **NEVER** show authenticated UI (user avatar, account tab, order history) to unauthenticated users — even briefly during a page load or route transition.
- **Rule:** Auth-gated elements MUST be conditionally rendered with a ternary that checks `session !== null`, not just a CSS `hidden` class. Server-rendered pages must check auth on the server, not the client, to prevent flicker.
- **Check:** Grep for `session?.user` or `isLoggedIn` in modified UI files. Verify the fallback branch (`null` / `<PublicFallback />`) is explicitly coded, not assumed.

