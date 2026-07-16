# UX State Matrix Template
# ========================
# PURPOSE: Used in L2/L3 tasks whenever UI components, navigation, auth state,
# or data visibility changes. Forces the AI to think like a QA engineer —
# "what does the user actually SEE at every possible state?"
#
# HOW TO USE:
#   1. Copy the relevant table(s) below into implementation_plan.md
#   2. Fill in every cell before writing a single line of code
#   3. The Alignment Auditor will verify the code matches this matrix
#
# WHY THIS EXISTS:
#   The #1 source of bugs in Jayeon OS is "ghost UI" — components that render
#   when they shouldn't (e.g., "Account" tab visible to logged-out users,
#   order count badge showing "0" instead of being hidden).
#   This matrix makes those bugs impossible to ship.

---

## TEMPLATE A: Auth-Gated Component States

Use when modifying any component that behaves differently based on login state.

| Component / Element | LOGGED_OUT | LOGGED_IN (Customer) | LOGGED_IN (Farmer) | LOGGED_IN (Admin) |
|---|---|---|---|---|
| [Component Name] | [Hidden / Shows X] | [Shows Y] | [Shows Z] | [Shows W] |
| [Button Name] | [Disabled / Hidden] | [Enabled] | [N/A] | [Enabled + Extra] |
| [Data Field] | [Shows placeholder] | [Shows real data] | [N/A] | [Shows real data] |

### Rules for filling this table:
- NEVER write "same as above" — copy the exact value
- NEVER write "N/A" for a component that IS visible on that role — it must be explicit
- If a component is hidden, write "HIDDEN (not rendered)" not "Hidden"
- If a component is disabled, write "DISABLED (rendered, not clickable)"

---

## TEMPLATE B: Network Request States

Use when modifying any component that makes API calls.

| State | What User Sees | What Code Must Do |
|---|---|---|
| LOADING (initial) | Skeleton / spinner visible | `isLoading: true`, data: null |
| LOADING (refresh) | Skeleton overlays old data | `isRefreshing: true`, data: previous |
| SUCCESS | Data rendered | `isLoading: false`, data: populated |
| ERROR (network) | Human-readable message + Retry button | `error: "Can't load X. Check connection."` |
| ERROR (auth) | Redirect to login | Catch 401, clear session, redirect |
| ERROR (server) | "Something went wrong. Try again." | `error: "Please try again"` (NOT "500 Internal Server Error") |
| EMPTY (no data) | Empty state with CTA, not blank screen | Explicit empty state component |

### Rule: Every async component MUST implement all 7 states explicitly.
### A component with loading but no error state FAILS the UX eval.

---

## TEMPLATE C: Navigation Visibility Matrix

Use when modifying bottom nav, tab bars, or any navigation element.

| Nav Item | Public (no auth) | Customer Session | Farmer Session | Admin Session |
|---|---|---|---|---|
| Home / Store | ✅ Visible | ✅ Visible | ✅ Visible | ✅ Visible |
| Cart | ✅ Visible (empty) | ✅ Visible (with count) | ❌ Hidden | ❌ Hidden |
| Orders | ❌ Hidden | ✅ Visible | ❌ Hidden | ✅ Visible |
| Farm Dashboard | ❌ Hidden | ❌ Hidden | ✅ Visible | ✅ Visible |
| Admin Panel | ❌ Hidden | ❌ Hidden | ❌ Hidden | ✅ Visible |
| Account | ❌ Shows "Login" | ✅ Shows avatar | ✅ Shows avatar | ✅ Shows avatar |

### Fill this table for your specific change before modifying any nav code.

---

## TEMPLATE D: Form Submission States

Use when modifying any form (onboarding, checkout, login, etc.)

| Step | User Action | What UI Shows | What Code Does |
|---|---|---|---|
| Idle | — | Form fields, Submit button enabled | Default state |
| Validating | User clicks Submit | Button disabled, spinner on button | Client-side validation runs |
| Submitting | Validation passed | "Submitting..." text, all fields disabled | POST request fires |
| Success | Server returns 200 | Success message OR redirect | Clear form, show confirmation |
| Error (validation) | Server returns 400 | Field-level error messages inline | Show specific field errors |
| Error (auth) | Server returns 401 | "Session expired. Please log in again." | Clear session, redirect to login |
| Error (server) | Server returns 500 | "Something went wrong. Try again." + Retry | Re-enable Submit button |
| Error (network) | fetch() throws | "No connection. Check your internet." | Re-enable Submit button |

---

## EXAMPLE: Filled Matrix for Login Form (Reference)

### Network Request States
| State | What User Sees | Code |
|---|---|---|
| LOADING | "Logging in..." spinner, button disabled | `isLoading: true` |
| SUCCESS | Redirect to dashboard | `router.push('/dashboard')` |
| ERROR (wrong password) | "Incorrect email or password." inline | `setError('Incorrect email or password.')` |
| ERROR (network) | "Can't connect. Check your internet." | `setError('Can\'t connect. Check your internet.')` |
| ERROR (account locked) | "Too many attempts. Try in 15 minutes." | `setError('Too many attempts...')` |

### The key: The user NEVER sees "401 Unauthorized", "ECONNREFUSED", or "Internal Server Error".
