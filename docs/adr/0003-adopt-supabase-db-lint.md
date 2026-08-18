# ADR-0003: Adopt supabase db lint for Pre-Merge Security Linting

- **Status**: Accepted
- **Date**: 2026-08-18
- **Author**: Technical Lead
- **Stage**: 1 (CI Basics)

---

## Context
Jayeon OS uses Supabase as its primary database. Supabase Row Level Security (RLS) is the primary mechanism preventing unauthorized access across multi-tenant actors. A single migration that creates a table without RLS, or defines a `SECURITY DEFINER` function without a `search_path`, introduces critical data exposure risks.

## Decision
Adopt `supabase db lint --level error` as a required CI status check on every PR touching database migrations.

Implementation:
- Workflow file: `.github/workflows/db-security-lint.yml`
- Triggers: pull_request on SQL paths, push to main
- Runs `supabase db reset` then `supabase db lint --level error`
- Also runs `supabase gen types typescript --local` to verify TypeScript contracts stay in sync with schema

## Consequences
- **Positive:** Tables without RLS and functions with mutable search paths are blocked from merging.
- **Negative:** Adds ~45 seconds to PR CI checks.
- **Process:** Frontend and backend types must be kept in sync before merging schema changes.
