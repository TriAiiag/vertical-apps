# Git Protocol — Jayeon OS
# =========================
# PURPOSE: Every L3 task MUST follow this protocol.
# It guarantees a clean rollback path even if catastrophic failure occurs mid-task.
#
# WHY THIS EXISTS:
#   L3 changes touch auth, trust boundaries, or architecture.
#   A half-applied L3 change (crash, wrong edit, misdiagnosis) can leave the
#   codebase in a broken state with no recovery path.
#   This protocol ensures every L3 task is atomic — either fully applied or fully reverted.

<!-- SUPERSEDED (2026-11-20): this protocol predates canonical v2. T1–T4 risk tiers,
     CAP-AUDIT-001 (lead-only sensitive repository work; review hats are lenses, not
     worker invocations) and human merge authority govern — see
     docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md and root AGENTS.md §8. The
     merge steps below are superseded: open a PR and STOP — the human owner merges.
     Retained as historical/task-specific guidance. -->

---

## Step 1: Before Any L3 Work — Branch and Stash

```powershell
# 1. Save any uncommitted work (should be none — always start clean)
git stash

# 2. Create a task branch. Use this naming format EXACTLY:
#    tcl-YYYY-MM-DD-{task-slug}
#    Examples:
#      tcl-2026-07-06-auth-companion-chat
#      tcl-2026-07-06-products-create-guard
#      tcl-2026-07-06-ux-vitality-error-state
git checkout -b tcl-2026-07-06-{task-slug}

# 3. Confirm you're on the new branch before touching any file
git branch --show-current
```

**AI Rule:** Do NOT begin editing files until you see the new branch name confirmed.

---

## Step 2: Commit Format (After Each Logical Unit of Work)

Use this commit message format:

```
{type}({domain}): {description}

{body — what changed and why}

TCL-{tier} | Eval: {score}/12 | tsc: {pass/fail}
```

**Types:**
- `fix` — bug fix
- `feat` — new feature
- `hardening` — security improvement (most L3 commits are this)
- `refactor` — restructure with no behavior change
- `docs` — `.agents/` protocol files only

**Examples:**
```
hardening(security): add requireFarmerSession to companion/chat route

Anonymous callers could invoke the AI companion without authentication.
Fix: requireFarmerSession added as first gate before rate limiting.
Identity now comes from JWT, not request body.

TCL-L3 | Eval: 11/12 → 12/12 | tsc: pass
```

```
fix(ux): replace technical error messages in VitalityTab and useCustomerApp

User-facing catch blocks contained "Failed to fetch vitality stats" 
(console.error) and "Internal Server Error" (direct passthrough).
Fixed: graceful degradation with fallback defaults. catch-pattern domain 10.

TCL-L2 | Eval: 9/12 → 10/12 | tsc: pass
```

---

## Step 3: Verification Gate (Before Merging)

```powershell
# Run the full eval suite — must be >= starting score
python .agents\evals\jayeon_evals.py

# Run tsc on every app touched
npx tsc --noEmit --project apps\os-gateway\tsconfig.json
npx tsc --noEmit --project apps\JayeoneOS-Customer\tsconfig.json
npx tsc --noEmit --project apps\JayeoneOS-Native\tsconfig.json
```

**Only merge if:** eval score >= session start score AND all tsc exit code 0.

---

## Step 4: Merge or Rollback

### Merge (all gates pass)
```powershell
git checkout main
git merge tcl-2026-07-06-{task-slug} --no-ff -m "TCL-L3 merge: {task-slug}"
git branch -d tcl-2026-07-06-{task-slug}
```

### Partial Rollback (single bad file)
```powershell
# Revert one file to its state before the branch
git checkout main -- apps/os-gateway/src/app/api/companion/chat/route.ts
```

### Full Rollback (catastrophic failure)
```powershell
# Nuclear option — abandon the branch entirely
git checkout main
git branch -D tcl-2026-07-06-{task-slug}
# Everything is back to before. No damage.
```

---

## Abort Diagnostic Report (3-Strike Rule Triggered)

When the auto-fix rule triggers (3 failed attempts), stop immediately and produce this report:

```markdown
## ABORT DIAGNOSTIC — TCL Auto-Fix Limit Reached

**Task:** [What were you trying to do]
**Branch:** tcl-YYYY-MM-DD-{task-slug}
**Attempts:** 3

### What Was Tried
1. Attempt 1: [what you changed and the result]
2. Attempt 2: [what you changed and the result]
3. Attempt 3: [what you changed and the result]

### Current Failure
**Oracle output:**
[paste exact error/failure output here]

**Root cause hypothesis:**
[Your best diagnosis — what you think is wrong]

### Files Changed (may need manual review)
- [file 1] — [what was changed]
- [file 2] — [what was changed]

### Recommended Next Step
[What a human engineer should look at]

### Rollback Command
git checkout main && git branch -D tcl-YYYY-MM-DD-{task-slug}
```

**AI Rule:** After producing this report, take NO further action on this task.
Wait for human guidance. Do not attempt a 4th fix.

---

## Quick Reference Card

| Situation | Command |
|---|---|
| Start L3 task | `git checkout -b tcl-YYYY-MM-DD-{slug}` |
| Save progress mid-task | `git add -A && git commit -m "WIP: {description}"` |
| Check current branch | `git branch --show-current` |
| See what changed | `git diff main` |
| Merge success | `git checkout main && git merge tcl-... --no-ff` |
| Revert one file | `git checkout main -- {filepath}` |
| Full abort | `git checkout main && git branch -D tcl-...` |
| View branch history | `git log --oneline tcl-... ^main` |
