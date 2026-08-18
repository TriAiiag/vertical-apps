# Phase 1 Inventory Template — Database Migration Consolidation

This template is the **Phase 1 output artifact** for the consolidation plan. Every manual SQL script in `apps/os-gateway/scripts/sql/` must have one row in `inventory.md`. Every duplicate must have a resolution decision. Every dependency must be documented.

**Without this artifact, Phase 2 is guessing. With it, Phase 2 is mechanical execution.**

---

## How to Use This Template

1. Copy `inventory.md` to your repo at `docs/consolidation/inventory.md`
2. For each of the 63 files in `apps/os-gateway/scripts/sql/`:
   - Read the file
   - Fill out one row in the inventory table
   - Run `git log --oneline scripts/sql/<filename>` to find created/modified dates
   - Run a schema diff against prod to determine if it's been applied
3. Fill out the duplicate resolution table for every function/table defined in multiple files
4. Fill out the dependency graph (topological sort order)
5. Fill out the drift report (scripts modified but never applied to prod)
6. **Get human review approval** before Phase 2 starts — this is the artifact that gates the rest of the work

---

## Files in This Template

- `inventory.md` — Per-file inventory (the main artifact)
- `duplicate-resolution.md` — Decision log for functions/tables defined in multiple scripts
- `dependency-order.md` — Topological sort of which scripts must run before which
- `drift-report.md` — Scripts modified in git but not applied to prod
- `prod-vs-consolidated-diff.md` — The diff output from Phase 0 that this inventory reconciles

---

## Reviewer Checklist

Before approving Phase 1 completion, the reviewer (DB team lead) must verify:

- [ ] Every file in `apps/os-gateway/scripts/sql/*.sql` has a row in `inventory.md`
- [ ] Every duplicate function has a resolution entry in `duplicate-resolution.md` with rationale
- [ ] The dependency order in `dependency-order.md` forms a DAG (no cycles)
- [ ] The drift report accounts for every git commit that touched a script file
- [ ] The prod-vs-consolidated diff has been explained (every line item)
- [ ] Target migration file mapping is complete — every script is assigned to one of the 7 consolidated migration files

If any box is unchecked, Phase 2 cannot start.

---

## Why This Artifact Matters

Most consolidation failures happen because the team skips Phase 1 inventory. They jump to "let's write the consolidated migrations" and discover mid-Phase-2 that:
- A function defined in 3 different scripts has 3 different signatures
- A script that touches `wallet_ledgers` was never applied to prod
- A column was added to prod via the dashboard, not via migration
- Two scripts both create the same index with different names

The inventory catches all of these **before** you write a single consolidated migration. The cost of writing the inventory is ~4 hours. The cost of discovering these issues mid-Phase-2 is ~2 weeks of rework.

Don't skip Phase 1. Don't make the inventory a Notion doc. Make it a real markdown file in the repo. Review it. Approve it. Then execute Phase 2 with confidence.
