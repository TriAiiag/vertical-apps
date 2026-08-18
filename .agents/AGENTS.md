# NeuroGolf 2026 Competition Rules

## Competition Context
- **Competition**: NeuroGolf 2026 (Kaggle ARC-AGI)
- **Goal**: Solve 400 ARC tasks by submitting ONNX models
- **Scoring**: Each task scores `25 - ln(cost)` where cost = ONNX file size in bytes
- **Data**: Tasks are in `R:\neurogolf-2026\task001.json` through `task400.json`
- **Project**: `C:\Users\srami\TriAiiag_Jayeon_oS\NeuroGolf2026\`
- **Python venv**: `C:\Users\srami\TriAiiag_Jayeon_oS\TriageGeist_Project\.venv\`
- **Current high score**: 526.24 (31 tasks solved, formula: Σ(25 - ln(file_size_bytes)))
- **Previous submitted high**: 348.27

## ABSOLUTE RULES (Never Break These)

### Rule 1: NEVER Replace Working Code
- The `detect_and_solve_rule()` function in `rule_solver.py` is the PROVEN baseline that produced 348.27.
- NEVER replace it. Only ADD new solvers as fallback tiers BELOW it in `batch_router.py`.
- Any new solver goes in `batch_router.py` as TIER 1, TIER 2, etc. — always AFTER TIER 0.

### Rule 2: NEVER Use Hardcoded Parameters in ONNX Models
- The Kaggle hidden test set randomizes colors and object positions.
- Any ONNX model that hardcodes specific colors (e.g., `color_map_{3: 4}`) or fixed positions (e.g., `crop_fixed_0_0_3_3`) will FAIL on hidden data.
- ONLY use **adaptive/dynamic rules** that compute their behavior from the input grid at inference time.
- Safe rules: `flip_h`, `flip_v`, `flip_hv`, `rotate_90/180/270`, `transpose`, `bbox_extract`, `gravity_down/up`, `extract_largest_object`, `extract_smallest_object`, `concat_h_h`, `concat_v_v`, `mirror_4quad`, `upscale_xN`, `tile_NxM`
- Unsafe rules: `color_map_{...}`, `crop_fixed_X_Y_H_W`, `filter_color_N`, `crop_to_color_N`, `single_color_extract_N`

### Rule 3: ALWAYS Verify Before Submitting
- Run `batch_router.py` which verifies every ONNX model against the task's TEST set (not just training).
- If a model FAILS test verification, it gets removed automatically.
- NEVER submit without running the full verification pipeline.

### Rule 4: ALWAYS Keep Score Monotonically Increasing
- Before making changes, record the current score.
- After changes, run `batch_router.py` and compare.
- If the score DECREASED, REVERT immediately.
- The submission.zip should only be uploaded if score >= previous high score.

## Architecture Overview

### Key Files
- `rule_solver.py`: Contains `analyze_task()` (pattern detection in NumPy) and `_get_adaptive_model()` (PyTorch ONNX-exportable modules). Also contains `detect_and_solve_rule()` which is the main entry point.
- `batch_router.py`: Iterates all 400 tasks, calls solvers in tier order, exports ONNX, verifies, creates submission.zip.
- `search_engine.py`: BFS/DFS program synthesis engine that discovers multi-step rule sequences.
- `pattern_scanner.py`: Older pattern scanner (superseded by search_engine.py).
- `scoring_engine.py`: Calculates ONNX cost scores.
- `fingerprinter.py`: Extracts task metadata/fingerprints.
- `task_mapping.json`: Maps task basenames to Kaggle submission names.

### How Rules Work
1. **NumPy Detection** (`analyze_task` in `rule_solver.py`): Checks if a rule (e.g., flip_h) transforms all training inputs to outputs correctly.
2. **PyTorch Module** (`_get_adaptive_model`): Returns an `nn.Module` that performs the same transformation using only tensor operations. These modules use helper functions like `_get_col_perms()`, `_get_row_perms()`, `_get_bbox_shifts()` to dynamically compute permutation matrices from the input shape.
3. **ONNX Export** (`batch_router.py`): Exports the PyTorch module to `.onnx` format with `torch.onnx.export()`.
4. **Verification**: Loads the ONNX with `onnxruntime` and checks against test examples.

### How to Add a New Rule (Step by Step)
1. In `analyze_task()` (rule_solver.py), add a NumPy check that tests if the rule solves all training examples.
2. In `_get_adaptive_model()`, add the PyTorch `nn.Module` equivalent using ONLY dynamic tensor operations (no hardcoded values from the training data).
3. Add the rule type to `SIZE_ADAPTIVE_TYPES` set.
4. Run `batch_router.py` to verify it works AND doesn't break existing solved tasks.
5. Compare score to baseline — must be >= previous score.

### What DOES Generalize vs What DOESN'T
| Generalizes ✓ | Does NOT Generalize ✗ |
|---|---|
| Geometric transforms (flip, rotate, transpose) | Hardcoded color mappings |
| Dynamic object extraction (largest/smallest by connected components) | Fixed crop positions |
| Dynamic bbox crop (crop to non-zero region) | Specific color filters |
| Gravity (sort non-zero values) | Fixed border sizes |
| Tiling/Upscaling (factor is structural, not data-dependent) | Task-specific lookup tables |

## Workflow for Any AI Session
1. Read this AGENTS.md FIRST.
2. Read `rule_solver.py` to understand existing rules.
3. Identify unsolved tasks by running `search_engine.py` or `pattern_scanner.py`.
4. For each new rule idea, ask: "Does this rule depend on specific colors or positions from the training data?" If yes, DON'T implement it. Make it dynamic instead.
5. Implement the NumPy check + PyTorch module.
6. Run `batch_router.py` and verify score >= baseline.
7. Only then create submission.zip for upload.

---

# Jayeon OS — Production Verification Protocol

These rules apply to ALL AI agents working on the Jayeon OS codebase
(`apps/` directory). They are non-negotiable and load automatically.

## Workflow for Any Jayeon OS Session

1. **Read `catch-patterns.md` first.** Understand what domains this session touches.
2. **Read `NEW_FINDINGS.md`.** Check for [PENDING] entries from prior sessions — these are known issues not yet in the eval suite.
3. **Run the full eval suite before starting.** Establish the real baseline score:
   `python .agents\evals\jayeon_evals.py`
4. **Do not trust prior session claims.** Read the actual file at the claimed line to verify.
5. **Classify your task tier** using `.agents/skills/tiered-cognitive-loop/SKILL.md` before touching any file.
6. **Execute tasks one at a time.** After each file change, read it back and show the changed lines.
7. **After every group of changes, run the oracle.** Record the output in `task.md`.
8. **Only mark `[x]` after the oracle confirms the fix**, not after the edit is made.
9. **If you find a new issue not covered by evals**, write it to `NEW_FINDINGS.md` immediately using the [TEMPLATE] at the bottom of that file.

## Oracles (Machine Ground Truth — Always Correct)

| Pillar | Oracle Command | Passing Condition |
|--------|---------------|-------------------|
| All pillars | `python .agents\evals\jayeon_evals.py` | Same or higher score than session start |
| Security | `python sca_v2.py` | 0 HIGH or CRITICAL findings |
| Compilation | `npx tsc --noEmit` in each app | Exit code 0 in all 3 apps |
| Auth coverage | `grep -rn "await fetch(" apps/ --include="*.ts" --include="*.tsx"` | Every result has `Authorization` in context |
| Accessibility | SCA `[A11Y-*]` rules | 0 findings |

## Forbidden Statements (Self-Reporting)

An AI MUST NOT say any of the following without immediately providing oracle output:
- "Security is done" / "Pillar 1 is complete"
- "It compiles" / "No TypeScript errors"
- "All instances are fixed" / "The pattern is gone"
- "I added the auth header"
- "Done" / "Complete" / "Finished"

The correct form is always: **make the claim + show the evidence in the same response.**

## New Findings Protocol

When you find a bug or anti-pattern NOT in the eval suite:
1. Fix the immediate issue
2. Write to `.agents/NEW_FINDINGS.md` using the template at the bottom of that file
3. Tell the user what you found and ask if they want it added as a permanent eval
4. Reference `.agents/evals/eval_writer_guide.py` to write the eval probe

---

# Database Engineering & Supabase Migration Protocol

These rules apply to ALL AI agents creating, modifying, or reviewing PostgreSQL / Supabase code in Jayeon OS.

## 1. Ground Truth Over Speculation
- Never assume database schema or missing tables from partial file reads.
- Ground all recommendations on live catalog exports (`pg_proc`, `information_schema.tables`, `pg_views`) or linter error outputs.

## 2. Dynamic Catalog Introspection (Prevent 42725)
- For all FUNCTION modifications: Always use dynamic `DO $$` blocks iterating `pg_proc` with `pg_get_function_identity_arguments(p.oid)`. Never hardcode static function signatures to prevent Postgres Error 42725 (overload collision).
- For all TABLE/POLICY modifications: Wrap in `IF EXISTS` and query `information_schema.tables`.

## 3. PostgreSQL Privilege Inheritance Law
- Remember that `anon` and `authenticated` inherit EXECUTE permissions from `PUBLIC`.
- When revoking function access, always execute:
  `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;`

## 4. Financial Integrity (Zero FLOAT)
- Never use `FLOAT` or `REAL` for financial balances, ledger entries, or amounts.
- Always use `INTEGER` (in paise) or `NUMERIC(19,4)`.

## 5. Performance & Concurrency
- Every Foreign Key must have an accompanying index (`CREATE INDEX idx_<table>_<fk>`).
- Use `CREATE INDEX CONCURRENTLY` in live production where supported.
- For large tables, add constraints with `NOT VALID` followed by `VALIDATE CONSTRAINT`.

## 6. Views Invoker Rule
- All public schema views must be created/altered with `SET (security_invoker = true)`.

## 7. Forward-Only Migrations
- Always write idempotent, forward-fixing migrations (`IF NOT EXISTS` / `IF EXISTS`). Never write data-destroying rollbacks in production.
- Never use `service_role` in client components or export it via `NEXT_PUBLIC_*`.

