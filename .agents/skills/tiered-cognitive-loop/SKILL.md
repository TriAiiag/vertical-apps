---
name: tiered-cognitive-loop
description: "[LEGACY — SUPERSEDED BY T1–T4 (docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md); DO NOT TRIGGER for repository tasks] Original: A Tiered Cognitive Loop (TCL) that enforces rigorous architectural standards, adversarial subagent reviews, and git-based rollbacks for every codebase modification. Trigger this skill whenever the user requests a code change."
---

# Tiered Cognitive Loop (TCL)

<!-- SUPERSEDED (2026-11-20) — pre-canonical v2. T1–T4 risk tiers, CAP-AUDIT-001 and
     human merge authority govern: docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md.
     Retained as task-specific history/guidance. Merge steps superseded: open a PR and
     stop — the human owner merges. Do NOT trigger this skill for repository tasks;
     classify per the discipline doc instead. -->

## Overview
This skill guarantees flawless execution on edge mobile and laptop devices by enforcing a rigorous, stateful Cognitive Loop. It uses your native `task.md` for state tracking, `invoke_subagent` for parallel adversarial reviews, and Git for reliable rollbacks. Token cost is secondary to absolute perfection.

## Initial Phase: Discover & Triage
Whenever a code change is requested, you MUST perform **Phase 0: Discover**:
1. Read the user's request.
2. Use research tools (`grep_search`, `view_file`) to analyze the scope.
3. **Domain Triage:** Read `.agents/catch-patterns.md`. Classify which domains this change touches (e.g., Privacy/GDPR, Accessibility, Observability, Resilience, Security, i18n).
4. Classify the task into a Tier:
   - **L1 (Trivial):** Typo fixes, minor CSS tweaks, single-file <20 lines.
   - **L2 (Standard):** Most features, bug fixes across 1-3 files.
   - **L3 (Architectural):** New APIs, database changes, security, or core logic affecting the "Thin Client" architecture.

## ⚠️ AUTOMATIC L3 TRIGGERS (Never Downgrade These)
If the change touches ANY of the following, it is **AUTOMATICALLY L3** — no classification judgment needed:
| File / Pattern | Reason |
|---|---|
| `route-guards.ts`, `middleware.ts` | Auth boundary — one bug = full data exposure |
| Any `tsconfig.json` | Compilation contract — affects all 3 apps |
| Any `/api/**/route.ts` | Server-side trust boundary |
| `supabase` schema, migrations | Data contract — irreversible without rollback |
| `AGENTS.md`, `catch-patterns.md`, `SKILL.md` | Protocol files — changing them changes future AI behavior |
| Any file adding/removing an `export` used across apps | Monorepo contract breach risk |
| `fetchWithRetry`, `getSession`, `Authorization` patterns | Resilience and security fundamentals |

An agent MUST NOT reclassify these as L1 or L2 regardless of how small the diff appears.

## Execution Rules by Tier

### L1 (Trivial)
1. **Plan & Act:** Make the changes.
2. **QA Tester:** Run the linter/typechecker.
3. **VERIFY (Mandatory):** Call `view_file` on every modified file. Show the exact changed lines as proof. Do NOT summarize — show the actual content.
4. **Finish:** Summarize in a walkthrough.

### L2 (Standard)
1. **Plan & UX Walkthrough:** Update `implementation_plan.md`.
   - Copy the relevant template from `.agents/ux-state-matrix.md` and fill every cell.
   - Reference `.agents/examples/golden-examples.md` for an example of what a correct response looks like.
   - You MUST explicitly write out what the user sees at every state (LOADING / ERROR / SUCCESS / EMPTY).
2. **Redundancy Check:** Search the codebase to ensure this logic doesn't already exist.
3. **Actor:** Execute the code changes.
4. **VERIFY (Mandatory — cannot be skipped):**
   - Call `view_file` on EVERY modified file. Show the exact changed lines — do not summarize.
   - If fixing a pattern across multiple files (e.g., missing auth headers), run `grep_search` for the old bad pattern. Show the output. Zero results required before proceeding.
   - Run the acceptance criterion from `implementation_plan.md` for this specific task.
5. **Post-Implementation Alignment Check:** Verify the diff against `implementation_plan.md` and `.agents/catch-patterns.md`. Did you introduce drift, scope creep, or violate any triaged domain rules?
5. **Adversarial Review:** Invoke the `self` subagent with the role `Reviewer` and prompt: "Review these specific file changes for bugs, edge cases, and logic flaws against .agents/catch-patterns.md. Output a structured JSON critique."
6. **QA Tester:** Detect test environment (e.g., `package.json` scripts) and run tests/linters.
   - *Auto-Fix Rule:* If a test fails, you have 3 attempts to fix it. If it still fails, abort with a diagnostic report.

### L3 (Architectural) - MAXIMUM RIGOR
1. **Git Stash:** Run `git stash` and `git checkout -b tcl-{run_id}` before acting.
2. **Plan & UX Walkthrough:** Update `implementation_plan.md`.
   - Copy the relevant template(s) from `.agents/ux-state-matrix.md` and fill EVERY cell before writing code.
   - Reference `.agents/examples/golden-examples.md` Example 1 or 4 for correct L3 response format.
   - Write the full auth-state and network-state matrix. The Alignment Auditor will verify code matches it.
3. **Architecture & Domain Alignment:** Open `.architecture-tenets.md` and `.agents/catch-patterns.md` and explicitly verify every checklist item against your triaged domains.
4. **Actor:** Execute code.
5. **VERIFY (Mandatory — cannot be skipped):**
   - Call `view_file` on EVERY modified file. Show the exact changed lines — do not summarize.
   - Grep for eliminated patterns. Show output proving zero remaining instances.
   - Run the oracle for the affected pillar:
     - Security changes → `python sca_v2.py` — must show 0 findings for changed files
     - Compilation changes → `npx tsc --noEmit` — must exit code 0
     - Auth changes → grep `"await fetch("` — confirm no bare fetch remains in changed files
   - Record oracle output in `task.md`. Only mark `[x]` after oracle passes.
6. **Post-Implementation Audits (DYNAMIC VERIFICATION):****
   - **Alignment Auditor:** Read instructions in `subagent_prompts/alignment-auditor.txt`. Compare git diff against `implementation_plan.md` and `.agents/catch-patterns.md`. If drift or domain violations exist, self-correct immediately (max 1 retry).
   - **Integration Auditor:** Read instructions in `subagent_prompts/integration-auditor.txt`. Trace callers across the monorepo. Ensure zero breaking signature mismatches or contract breaches (max 1 retry).
6. **Parallel Subagents:** Use `invoke_subagent` to spawn TWO subagents simultaneously:
   - **Skeptic:** "Attack this implementation against .agents/catch-patterns.md. What security vulnerabilities, GDPR leaks, accessibility omissions, or edge-device memory leaks exist?"
   - **Profiler:** "Analyze the performance footprint. Does this violate the Thin Client rule or bloat the bundle?"
7. **Address Feedback:** Fix any issues found by the subagents.
8. **QA Tester:** Run all tests. (3-strike auto-fix rule applies).
9. **Git Commit:** If successful, merge. If catastrophic failure, `git reset --hard` to rollback.

## State Management
You MUST use `task.md` to track your progress through the loop. Do not skip steps.
A task is only marked `[x]` AFTER its oracle or read-back verification passes. "I made the change" is NOT sufficient — show the evidence.

## Error Handling
- If a subagent points out a flaw, you MUST address it. Do not ignore subagent warnings.
- If you cannot resolve a bug after 3 retries, present the diagnostic output to the user and ask for guidance.

## Anti-Pattern: Self-Reporting (NEVER DO THIS)
The following statements are FORBIDDEN without immediately following them with file evidence or oracle output:
- "I fixed X" → Must follow with `view_file` showing the fix
- "Security is done" → Must follow with SCA scanner output showing 0 findings
- "It compiles" → Must follow with `tsc --noEmit` exit code 0
- "All instances fixed" → Must follow with grep showing 0 remaining matches

If you catch yourself about to write one of these without evidence, stop and produce the evidence first.
