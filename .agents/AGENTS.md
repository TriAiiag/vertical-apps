# Jayeon OS — Production Verification Protocol

These rules apply to ALL AI agents working on the Jayeon OS codebase
(`apps/` directory). They are non-negotiable. Loading is per-seat: auto-loaded
into Antigravity sessions (observed 2026-11-20, issue #168 comment 7035030608);
pasted or manually loaded in other runtimes — see root `AGENTS.md` §6 for the
canonical session bootstrap.

## Workflow for Any Jayeon OS Session

1. **Read `.agents/catch-patterns.md` first.** Understand what domains this session touches.
2. **Read `.agents/NEW_FINDINGS.md`.** Check for [PENDING] entries from prior sessions — these are known issues not yet in the eval suite.
3. **Run the eval suite before starting when the task is T2+ or touches `apps/` code**
   (tier-proportional; T1 editorial rounds are exempt). Establish the real baseline score:
   `python .agents/evals/jayeon_evals.py`
4. **Do not trust prior session claims.** Read the actual file at the claimed line to verify.
5. **Classify your task tier** using `docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md` §1 (T1–T4)
   before touching any file (the legacy tiered-cognitive-loop skill is superseded).
6. **Execute tasks one at a time.** After each file change, read it back and show the changed lines.
7. **After every group of changes, run the oracle.** Record the output in `task.md`.
8. **Only mark `[x]` after the oracle confirms the fix**, not after the edit is made.
9. **If you find a new issue not covered by evals**, write it to `.agents/NEW_FINDINGS.md` immediately using the [TEMPLATE] at the bottom of that file.

## Oracles (Machine Ground Truth — Always Correct)

| Pillar | Oracle Command | Passing Condition |
|--------|---------------|-------------------|
| All pillars | `python .agents/evals/jayeon_evals.py` | Same or higher score than session start |
| Security | `python sca_v2.py` | 0 HIGH or CRITICAL findings |
| Compilation | `npx tsc -b --noEmit` in `apps/os-gateway`, `apps/JayeoneOS-Customer`, `apps/JayeoneOS-Native`, `apps/triaiiag-web`, `apps/simu` **+** `npm run typecheck` in `apps/shared-logic` | Exit code 0 in all six invocations (r209 O-1 final form) |
| Auth coverage | Linux/macOS: `grep -rn "await fetch(" apps/ --include="*.ts" --include="*.tsx"` · Windows PowerShell: `Get-ChildItem apps -Recurse -Include *.ts,*.tsx | Select-String -SimpleMatch "await fetch("` | Every result has `Authorization` in context |
| Accessibility | SCA `[A11Y-*]` rules | 0 findings |

Oracle commands use portable forward-slash paths; platform-specific invocation (PowerShell vs POSIX) is shown per row. A command that cannot run on the reviewing platform cannot be called an automated oracle — substitute the documented equivalent and record it.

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

