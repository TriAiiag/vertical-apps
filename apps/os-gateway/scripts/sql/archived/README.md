# Archived SQL Scripts

> **Notice**: All manual SQL scripts in this folder (`scripts/sql/archived/`) have been consolidated into the canonical, CI-tracked Supabase migrations directory at `supabase/migrations/` (repository root).

## Canonical Migrations Location
All database schema, tables, indexes, RLS policies, triggers, and RPC functions are defined and versioned in:
```
supabase/migrations/
├── 20260730000000_init_schema.sql
├── 20260807000000_harden_rls_policies.sql
├── 20260811000000_wallet_ledgers.sql
├── 20260812000000_ledger_imbalance_rpc.sql
├── 20260817000000_security_advisor_hardening.sql
├── 20260818000000_fulltext_search.sql
├── 20260818100000_consolidated_core_entities.sql
├── 20260818100001_consolidated_indexes.sql
├── 20260818100002_consolidated_financial_ledgers.sql
├── 20260818100003_consolidated_rls_policies.sql
├── 20260818100004_consolidated_rpc_functions.sql
├── 20260818100005_consolidated_triggers.sql
└── 20260818100006_consolidated_search_and_vault.sql
```

## Documentation
For complete historical decision logs, duplicate resolution, and dependency graph, see:
- [`docs/consolidation/inventory.md`](../../../docs/consolidation/inventory.md)
- [`docs/consolidation/duplicate-resolution.md`](../../../docs/consolidation/duplicate-resolution.md)
- [`docs/consolidation/dependency-order.md`](../../../docs/consolidation/dependency-order.md)
- [`docs/consolidation/drift-report.md`](../../../docs/consolidation/drift-report.md)
- [`docs/consolidation/prod-vs-consolidated-diff.md`](../../../docs/consolidation/prod-vs-consolidated-diff.md)
