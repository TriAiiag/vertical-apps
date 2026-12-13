---
name: tiered-cognitive-loop-auto
description: "[LEGACY — SUPERSEDED; autonomous overnight modification conflicts with human merge authority; DO NOT TRIGGER] Original: An Autonomous Tiered Cognitive Loop (TCL-Auto) that enforces rigorous architectural standards, machine-verifiable alignment & integration audits, and self-correction WITHOUT human pause gates. Trigger this skill for autonomous, overnight, or zero-intervention code modifications."
---

# Autonomous Tiered Cognitive Loop (TCL-Auto)

<!-- SUPERSEDED (2026-11-20) — pre-canonical v2. T1–T4 risk tiers, CAP-AUDIT-001 and
     human merge authority govern: docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md.
     Retained as task-specific history/guidance. Merge steps superseded: open a PR and
     stop — the human owner merges. Do NOT trigger this skill for repository tasks. -->

## Overview
This skill executes a 100% machine-verifiable, self-correcting cognitive loop for codebase modifications. Unlike standard TCL, **there are NO human pause gates**. It relies on automated Alignment Auditing (Plan vs. Diff), Integration Auditing (Upstream/Downstream tracing), Domain Triage, and Git rollbacks.

## Phase 0: Discover & Domain Triage
Whenever a task is initiated:
1. **Analyze Scope:** Read the user's request and inspect relevant files using `grep_search` and `view_file`.
2. **Domain Triage:** Read `.agents/catch-patterns.md`. Classify which domains are touched (Privacy/GDPR, Accessibility, Observability, Resilience, Security, i18n, Zero-Trust API Alignment).
3. **Assign Tier:**
   - **L1 (Trivial):** Single-file <20 lines (typos, minor styling).
   - **L2 (Standard):** Feature additions, bug fixes across 1-3 files.
   - **L3 (Architectural):** Multi-file refactors, API changes, security modifications, or core state changes.

## Execution Rules by Tier

### L1 (Trivial)
1. **Act:** Execute changes directly.
2. **QA Gate:** Run linter and typechecker (`npm run validate` or equivalent).
3. **Commit:** Auto-commit upon success.

### L2 (Standard)
1. **Plan & UX Matrix:** Document the implementation plan and visual state matrix in `implementation_plan.md`.
2. **Redundancy Check:** Verify identical utility functions/hooks do not already exist.
3. **Actor:** Execute code modifications.
4. **Gate 1: Alignment Audit (Plan vs. Reality):** Compare git diff against `implementation_plan.md` and `.agents/catch-patterns.md`.
   - *Self-Correction Rule:* If drift or unhandled states are detected, fix them immediately (max 1 retry).
5. **Gate 2: Reviewer Audit:** Review code for logic flaws and domain adherence.
6. **QA Gate:** Run test suite and linters (max 3 auto-fix attempts).
7. **Commit:** Auto-commit upon clean QA pass.

### L3 (Architectural) - FULL AUTONOMOUS RIGOR
1. **Git Stash & Branch:** Create a clean checkpoint: `git checkout -b tcl-auto-{run_id}`.
2. **Plan & State Matrix:** Update `implementation_plan.md`. Explicitly map out UI/API state matrices (e.g., `LOGGED_OUT` vs `LOGGED_IN`) and edge performance impact.
3. **Redundancy Check:** Use `grep_search` to verify the planned utility functions, hooks, or API routes do NOT already exist in the codebase before writing them.
4. **Actor:** Execute code modifications across targeted files.
4. **Gate 6: Alignment Auditor (Plan vs. Diff):**
   - Read instructions in `subagent_prompts/alignment-auditor.txt`.
   - Verify: Was every planned file touched? Were unplanned files modified (scope creep)? Did every UX matrix rule get implemented in code?
   - *Action:* If drift detected → self-correct with exact file/line targets (max 1 retry). If still failing → **ABORT with diagnostic report**.
5. **Gate 7: Integration Auditor (Upstream/Downstream/Cross-App):**
   - Read instructions in `subagent_prompts/integration-auditor.txt`.
   - Verify downstream importers, upstream dependencies, mid-stream shared hooks, and cross-app contracts (e.g., `os-gateway` vs `JayeoneOS-Customer`).
   - *Action:* If signature or contract breach detected → self-correct (max 1 retry). If still failing → **ABORT with diagnostic report**.
6. **Parallel Domain Swarm:** Invoke subagents or self-review against `.agents/catch-patterns.md`:
   - **Skeptic:** Check for OWASP vulnerabilities, GDPR PII leaks in `localStorage`, and missing accessibility ARIA tags.
   - **Profiler:** Check for bundle bloat and memory leaks on edge devices.
7. **QA Gate:** Execute full automated test suite, linting, and type checking. (3-strike auto-fix rule applies).
8. **Automated Finalization:**
   - If ALL gates pass: `git commit -m "feat/fix: [summary] (TCL-Auto verified)"`.
   - If any gate fails catastrophically after retries: `git reset --hard` to rollback, preserving log evidence in `.tcl-reports/`.
