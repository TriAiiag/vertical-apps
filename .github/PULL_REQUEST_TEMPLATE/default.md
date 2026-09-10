<!--
PR template — automatically used by GitHub when opening a new PR.
-->

## Summary

<!-- 2-4 sentences: what does this PR change and why? -->

## Change Type

- [ ] Bug fix (non-breaking)
- [ ] Feature (non-breaking)
- [ ] Breaking change (describe impact below)
- [ ] Documentation
- [ ] Refactor (no functional change)
- [ ] Database migration  ← check if any file under supabase/migrations/ or *.sql is touched
- [ ] CI/Build config

## Database Migration Risk Assessment

> **Only fill out if "Database migration" is checked above. Otherwise delete this entire section.**
>
> This section is required — PRs without it will be blocked by reviewers.

- **Migration file(s) changed**: <!-- e.g., `supabase/migrations/20260818000001_add_payouts_table.sql` -->
- **Tables affected**: <!-- list every table that will be ALTERed, CREATEd, or DROPped -->
- **Lock duration estimate**: <!-- `< 1 second` / `1-10 seconds` / `> 10 seconds — needs maintenance window` -->
- **Rollback plan**: <!-- forward-fix migration OR specific revert procedure. "Not reversible" is unacceptable. -->
- **Data backfill required**: <!-- yes/no, if yes describe how -->
- **Downstream impact**: <!-- e.g., frontend types need regen, RLS policies for this table need updating -->
- **`supabase db lint` passes**: <!-- yes/no -->
- **`supabase gen types` regenerated if schema changed**: <!-- yes/no/N-A -->
- **Tested on copy of prod data**: <!-- yes/no -->

## Test Plan

- [ ] Local migrations run clean against fresh Supabase (`supabase db reset`)
- [ ] CI workflow `Database Security & Types Lint` passes
- [ ] CI workflow `Secrets Scan` passes
- [ ] CI workflow `SQL Format Ratchet` passes (if SQL files changed)
- [ ] Manual smoke test in staging
- [ ] If DB migration: ADR written or referenced

## Checklist

- [ ] Code follows project conventions (see `CLAUDE.md` or `.agents/AGENTS.md`)
- [ ] No secrets committed (verified by gitleaks CI check)
- [ ] Self-reviewed the diff
- [ ] Updated relevant documentation
- [ ] If breaking change: announced in team channel and migration guide written
- [ ] If DB migration: forward-fix migration prepared in case of rollback need
