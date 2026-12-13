---
name: multi-hat-review
description: "[LEGACY — SUPERSEDED BY T1–T4; hats are review lenses, not worker invocations (CAP-AUDIT-001); DO NOT TRIGGER] Original: Systematic 4-hat adversarial review protocol (Attacker, Pessimist, Archeologist, QA Auditor) required before marking any L3 production change complete."
---

# Multi-Hat Code Review Protocol

<!-- SUPERSEDED (2026-11-20) — pre-canonical v2. T1–T4 risk tiers, CAP-AUDIT-001 and
     human merge authority govern: docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md.
     The four hats remain useful as review LENSES applied by the reviewing seat —
     they are not worker/subagent invocations and are not mandatory for every tier.
     Retained as task-specific history/guidance. -->

Use this skill whenever completing or reviewing Tier L3 (Production / Security / Core Architecture) code modifications.
Do NOT trust that code is correct simply because it compiles or passes basic grep checks.

## The 4 Mandatory Review Hats

When reviewing changed files (`view_file` on each modified file), apply every hat in sequence:

### 🔴 Hat 1: The Attacker (Adversarial Security)
Ask: *"How would an attacker bypass or exploit what was just written?"*
- **Client vs. Server Auth:** Is authentication enforced server-side (`requireFarmerSession` / `requireCustomerSession`), or is it merely client-side UX (`localStorage.getItem`)?
- **Spoofable Inputs:** Does IP resolution or rate limiting trust user-supplied headers (`x-real-ip`, `x-forwarded-for`)?
- **Silent Drop Vulnerabilities:** Do empty fallbacks (`|| ''`) cause invalid relative URLs or unhandled exceptions that silently drop audit logs or security alerts?
- **Information Leaks:** Does `catch (err: any)` pass verbatim `err.message` from database exceptions to API callers?

### 🟡 Hat 2: The Pessimist (Resilience & Edge Cases)
Ask: *"What happens when infrastructure or dependencies fail?"*
- **Missing Env Vars:** What happens if `NEXT_PUBLIC_SITE_URL` or `ADMIN_SESSION_SECRET` is unset?
- **Network Overload:** Does `fetchWithRetry` actually inspect `response.ok` / `5xx` / `429` status codes and `throw` an error so exponential backoff triggers?
- **Multi-Tenant Fallbacks:** Does an IP fallback return `127.0.0.1` in production, collapsing rate limiting for all unauthenticated callers into a single bucket?

### 🔵 Hat 3: The Archeologist (Documentation & Intent)
Ask: *"Does the code match its comments and architecture contracts?"*
- **Doc-Comment Mismatch:** Do JSDoc comments promise fallbacks or behaviors that were refactored or deleted?
- **Misleading Casts:** Are parameters double-casted (`as unknown as NextRequest`) when they already match the type signature?
- **Semantic Drift:** Will a future engineer or AI agent misread this code and introduce a regression?

### ⚫ Hat 4: The QA Auditor (Eval & Probe Robustness)
Ask: *"Are automated evaluation probes checking semantic correctness or just string presence?"*
- **Presence vs. Semantics:** Does an eval probe pass just because a keyword (`chunked`) appears in a comment? Ensure probes inspect non-comment code lines.
- **Exhaustive Assertions:** Does the probe verify both condition checking AND execution response (e.g., status check + `throw` statement)?

## Required Output Format

For every file reviewed, output findings in a clear table:

| File : Line | Hat | Finding | Severity (Critical / Medium / Low) | Action Taken |
| :--- | :---: | :--- | :---: | :--- |

Only mark the task complete after all Critical and Medium findings have been resolved and verified with `python .agents/evals/jayeon_evals.py`.
