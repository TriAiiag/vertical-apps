# Dependency Order & Topological Sort DAG

> **Topological Execution Order for Canonical Migrations (Zero Cycle Guarantee)**

```mermaid
graph TD
    M0[20260818100000_consolidated_core_entities.sql] --> M1[20260818100001_consolidated_indexes.sql]
    M0 --> M2[20260818100002_consolidated_financial_ledgers.sql]
    M0 --> M3[20260818100003_consolidated_rls_policies.sql]
    M2 --> M4[20260818100004_consolidated_rpc_functions.sql]
    M0 --> M5[20260818100005_consolidated_triggers.sql]
    M0 --> M6[20260818100006_consolidated_search_and_vault.sql]
```

### Execution DAG Stages:
1. **Stage 1 (Core Schema)**: `20260818100000_consolidated_core_entities.sql`
   - Creates all base tables: `farmers`, `customers`, `products`, `orders`, `order_items`, `arbiter_decisions`, `disputes`, `harvest_logs`.
   - Adds all missing schema columns (`crops`, `plot_boundary`, `market_grade`, `tcs_tax`, etc.).

2. **Stage 2 (Performance & Indexing)**: `20260818100001_consolidated_indexes.sql`
   - Adds foreign key B-Tree indexes, composite order lookup indexes, and unique constraints.

3. **Stage 3 (Financial Subsystem)**: `20260818100002_consolidated_financial_ledgers.sql`
   - Depends on `customers`, `farmers`, `orders`.
   - Creates `wallets`, `wallet_transactions`, `wallet_ledgers`, `payout_expenses`, `platform_expenses`.

4. **Stage 4 (Access Control)**: `20260818100003_consolidated_rls_policies.sql`
   - Enables RLS across all tables and binds service_role, farmer, customer, and admin policies.

5. **Stage 5 (Business Transactions & RPC)**: `20260818100004_consolidated_rpc_functions.sql`
   - Implements `process_checkout`, `cancel_order`, `assert_ledger_balance`, `calculate_trust_score`.

6. **Stage 6 (State Automation & Triggers)**: `20260818100005_consolidated_triggers.sql`
   - Implements `trg_updated_at`, order status audit history, and telemetry triggers.

7. **Stage 7 (AI Vault & Spatial Search)**: `20260818100006_consolidated_search_and_vault.sql`
   - Enables `vector`, `postgis` extensions, creates `geo_cache`, `intelligence_vault`, `knowledge_vault`, and GIN/HNSW indexes.
