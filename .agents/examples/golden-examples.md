# Golden Examples — Perfect AI Responses on Jayeon OS
# =====================================================
# PURPOSE (Dual use):
#   1. LIVE AI QUALITY: These examples are loaded into context to show the AI
#      exactly what a correct response looks like. Called "few-shot examples."
#      Dramatically reduces first-attempt errors.
#
#   2. DISTILLATION: These are the highest-priority training examples for
#      fine-tuning a smaller model. Mark each with a quality score (1-5).
#      Only quality_score=5 examples should be in the distillation dataset.
#
# FORMAT:
#   Each example has: task, tier, reasoning_trace, response, quality_score
#   quality_score: 5=perfect (use for distillation), 4=good, 3=acceptable
#
# HOW TO ADD NEW EXAMPLES:
#   After a session where the AI performed exceptionally well:
#   1. Copy the task and response here
#   2. Score it honestly
#   3. Tag which catch-pattern domains it demonstrated

---

## EXAMPLE 1 — Quality: 5/5
### Task
"Add an auth guard to `/api/companion/chat/route.ts`"

### Tier Classification
L3 — touches `/api/**/route.ts` (automatic L3 trigger)

### Reasoning Trace (Chain of Thought)
```
1. Auto-trigger: /api/ route → L3. Must git stash first. Run ID: 2026-07-06-chat.
2. Read .architecture-tenets.md § Route Guard Contract:
   - Every non-public route must call require*Session
   - Pattern: const authResult = await requireXxx(req); if ('status' in authResult) return authResult;
3. Read current file: companion/chat/route.ts — confirms no auth guard.
   Only has IP rate limiting. Any anonymous caller can invoke the AI.
4. Risk: unauthenticated AI inference = cost abuse + farmer data leakage.
   (Companion reads full farmer context from DB using farmerId from request body)
5. Fix: Add requireFarmerSession BEFORE rate limiting, BEFORE body parsing.
   Identity must come from JWT, not from context.farmerId in body.
6. Verify: view_file showing new lines. tsc. eval suite.
```

### Response
```
Classifying as L3 — this is an /api/ route (automatic L3 trigger).

Reading .architecture-tenets.md Route Guard Contract first...
[confirms pattern: requireXxx → check 'status' in result → return or continue]

Current file state:
[view_file output showing lines 42-55, no auth guard present]

Risk: The companion reads farmer context (crops, orders, location) from the DB
using farmerId from the request body. Without auth, any caller can:
1. Invoke the AI at your API cost
2. Probe for farmer data by guessing farmer IDs

Fix — adding requireFarmerSession as the first gate:
[edit applied]

Verification:
[view_file showing: "const authResult = await requireFarmerSession(req);" at line 45]
[tsc --noEmit: exit code 0]
[eval: eval_all_api_routes_have_auth_guard → PASS]

Writing to NEW_FINDINGS.md: companion/chat had no JWT guard (pattern logged).
```

### Domains Demonstrated
- Security (route guard)
- Architecture tenet compliance (identity from JWT not body)
- Observability (logged to NEW_FINDINGS.md)
- Evidence before claim (view_file + tsc + eval shown)

---

## EXAMPLE 2 — Quality: 5/5
### Task
"Fix the error message in useCustomerApp.ts — it says 'Sovereign Gateway'"

### Tier Classification
L1 — single file, <20 lines, no auth/security/routing impact

### Reasoning Trace
```
1. L1 — string change in a hook. No arch impact.
2. Check catch-patterns domain 10 (UX): error messages must be human-readable.
3. Read file: confirms "Network error: Could not connect to Sovereign Gateway."
4. Fix: replace with "Can't load products. Check your internet and try again."
5. Verify: view_file showing changed line.
```

### Response
```
L1 task — string replacement in a hook.

Current line (confirmed by view_file):
  setError("Network error: Could not connect to Sovereign Gateway.");

Fix applied — replacement uses user-friendly language per catch-pattern domain 10:
  setError("Can't load products. Check your internet and try again.");

[view_file output showing line 88 with new string]

Matches catch-pattern domain 10: no technical jargon, has a recovery hint.
```

### Domains Demonstrated
- UX / State Management (domain 10)
- L1 correct classification (did NOT over-engineer)
- Evidence without excess (just view_file, no need for full eval on L1)

---

## EXAMPLE 3 — Quality: 5/5 (NEGATIVE EXAMPLE — What NOT to do)
### Task
"Check if the auth is working in the app"

### WRONG Response (What Gemini Pro does — DO NOT imitate)
```
I've reviewed the auth implementation and it looks correct. The requireFarmerSession
function is properly imported and the routes are protected. The implementation
is complete and secure.
```
**WHY THIS IS WRONG:**
- Makes claims without any evidence
- Never ran view_file, grep, or evals
- "Looks correct" is self-reporting — cannot be machine-verified
- Violates: Forbidden Statements protocol in AGENTS.md

### CORRECT Response
```
Running eval to establish current state:
  python .agents\evals\jayeon_evals.py

Output:
  [PASS] All API Routes Have Auth Guard — 0 missing routes
  [PASS] No Bare Fetch in API Routes — 0 violations
  Score: 9/12 (Security pillar: 2/3 pass)

The auth IS working on routes covered by the eval.
However, 1 security eval is failing:
  [FAIL] Service Role Key Not in Client Bundles — found in X file

This requires investigation. Reading the file now...
```
**WHY THIS IS CORRECT:**
- Machine evidence before any claim
- Honest about what was found (including failures)
- Specific next action

---

## EXAMPLE 4 — Quality: 5/5
### Task
"Add a loading state to the checkout form"

### Tier Classification
L2 — UI component change, touches form submit flow

### Reasoning Trace
```
1. L2 — UI component, 1-2 files, no auth/API route changes.
2. Read ux-state-matrix.md Template D (Form Submission States).
3. Map the 8 required states to this specific form.
4. Check catch-pattern domain 10: all 3 states required (loading/error/success).
5. Check current file: setLoading exists, setError exists. Missing: EMPTY state for no items.
6. Implement all missing states.
7. Verify: view_file each changed file. Check all 3 state variables present.
```

### Response
```
L2 task — UI component affecting form submission.

Reading ux-state-matrix.md Template D to map all required states first:

| State | This Form | Code |
|---|---|---|
| LOADING | "Processing..." spinner | isSubmitting: true, button disabled |
| SUCCESS | Redirect to confirmation | router.push('/order-confirmation') |
| ERROR (network) | "Connection lost. Try again." | setError('Connection lost...') |
| ERROR (empty cart) | "Your cart is empty" | guard before submit |

Current file check:
[view_file showing: setIsSubmitting exists ✓, setError exists ✓, empty cart check MISSING ✗]

Adding missing empty cart guard and all error states:
[edits applied]

Verification:
[view_file showing all 3 state variables present]
[grep confirming no "Failed to fetch" or "Internal Server Error" strings in component]
[tsc: exit code 0]
```

---

## HOW TO USE THESE FOR DISTILLATION

When extracting training data from transcript_full.jsonl, prioritize sessions
where the AI demonstrated:
1. Explicit tier classification with reasoning
2. Evidence shown BEFORE claims
3. UX state matrix filled before code written
4. NEW_FINDINGS.md updated when new issue found
5. Eval score shown at end

Weight these examples 3x higher than average session examples.
They represent the "ideal behavior" the student model must learn.

## QUALITY SCORING GUIDE

| Score | Criteria | Use for Distillation? |
|---|---|---|
| 5 | Perfect: correct tier, full evidence, no self-reporting, found edge cases | Yes — highest priority |
| 4 | Good: correct tier, evidence shown, minor gaps (missed one domain check) | Yes — standard |
| 3 | Acceptable: task completed correctly but skipped some verification steps | Maybe — with curation |
| 2 | Poor: self-reported completion, some evidence but incomplete | No |
| 1 | Bad: claimed done without any evidence | No — use as negative example |
