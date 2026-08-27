# Phase 3 — START HERE

**Status**: 6 fixes drafted, 5 have CRITICAL BYPASSES found by red-team review. ONLY S-1 is verified safe.

---

## CRITICAL WARNING

**Do NOT apply FIX-S5, FIX-A1, FIX-A2, FIX-M1, FIX-M4 as-is.** They contain known security bypasses documented in `RED-TEAM-REVIEW-REPORT.md`.

**ONLY FIX-S1 is verified safe** — TypeScript compiles, eval flips FAIL → PASS, no bypasses found.

---

## What's in This Bundle

```
phase-3-execution/
├── START-HERE.md                        ← read this first
├── RED-TEAM-REVIEW-REPORT.md           ← CRITICAL — bypasses in all 5 subagent fixes
├── README-PHASE-3.md                    ← original README (now superseded by this file)
│
├── FIX-S1-admin-auth-backdoor.ts       ← ✅ SAFE TO APPLY (verified, no bypasses)
├── FIX-S5-onboard-auth.ts              ← ⛔ BYPASS: IDOR + deployment-breaking
├── FIX-A1-multi-sig-auth.ts            ← ⛔ BYPASS: regex evadable + SSRF
├── FIX-A2-anthropic-proxy.ts           ← ⛔ BYPASS: unhandled rejection + no budget
├── FIX-M1-android-build.gradle         ← ⛔ BYPASS: JS bundle not obfuscated
├── FIX-M4-auth-screen-wiring.tsx       ← ⛔ BYPASS: plaintext token + client-side gate
│
└── new_evals_phase3.py                  ← 5 behavioral evals (verified FAIL today)
```

---

## What to Do

### Step 1: Apply FIX-S1 (Safe)

This is the only verified fix. It:
- Removes hardcoded `jayeone2026` admin backdoor
- Fixes cookie format mismatch (S-3)
- TypeScript compiles clean
- S-1 eval flips from FAIL → PASS

**Before merging**: Set `ADMIN_PASSWORD_HASH` env var in production:
```bash
node -e "console.log(require('bcryptjs').hashSync('YOUR_REAL_PASSWORD', 10))"
```

### Step 2: Read RED-TEAM-REVIEW-REPORT.md

For each of the 5 remaining fixes (S-5, A-1, A-2, M-1, M-4), the report documents:
- The specific bypass vector
- Step-by-step exploitation
- Impact assessment
- Recommended fix

### Step 3: Redraft the 5 Fixes

Use the red-team findings to write corrected versions. For each fix:
1. Read the bypass vector in the red-team report
2. Address it in the redraft
3. Run adversarial review on the redraft
4. Run `tsc --noEmit` to verify compilation
5. Run the corresponding behavioral eval to verify FAIL → PASS flip
6. ADR + file:line in task.md

### Step 4: Register the 5 Behavioral Evals

The `new_evals_phase3.py` file contains 5 evals that correctly FAIL today (verified). Append them to `.agents/evals/jayeon_evals.py` and register in `run_all_evals()`. They will flip to PASS as each fix is correctly applied.

---

## The Meta-Lesson

This is why adversarial review is non-negotiable. I drafted 5 fixes, ran red-team review, and found critical bypasses in ALL 5. Without the review, these bypasses would have shipped to production.

**Every fix is wrong until proven secure.** The methodology caught 5 critical bypasses that would have provided false confidence of security.

The other AI's pattern of "fix → declare done" is what caused 64 P0s. This bundle demonstrates the correct pattern: "draft → adversarial review → redraft if bypasses found → verify → ship."

---

## S-1 Deployment Checklist

Before merging FIX-S1:
- [ ] `ADMIN_PASSWORD_HASH` env var set in production (bcrypt hash)
- [ ] `ADMIN_SESSION_SECRET` env var set (for cookie signing)
- [ ] `tsc --noEmit` passes
- [ ] `eval_no_hardcoded_admin_password` flips to PASS
- [ ] ADR written
- [ ] file:line in task.md
- [ ] Rotate the `jayeone2026` password (it's in git history forever)
