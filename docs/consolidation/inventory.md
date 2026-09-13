# Phase 1 Inventory — Per-File Decision Matrix (Complete 63 Files)

> **Status Legend**: ✅ Applied to prod | ⚠️ Modified in git / Drift | 🔁 Duplicate version | 🗄️ Archived
> **Action Legend**: INCLUDE (Consolidate into Phase 2 target) | SKIP (Already in init migration) | ARCHIVE (Superseded)

| # | Script Name | Domain | Touched Objects | Status | Applied to Prod? | Git Modified | Duplicates? | Target Consolidated Migration | Action |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `12.0_product_telemetry.sql` | Core Entities | Alters: products; Indexes: 2 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 2 | `12.1_fix_arbiter_decisions_id_type.sql` | Core Entities | Alters: arbiter_decisions | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 3 | `13.0_admin_security_and_planting_dates.sql` | RLS & Security | Alters: disease_detections, products, arbiter_decisions, farmers | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100003_consolidated_rls_policies.sql` | INCLUDE |
| 4 | `14.0_atomic_inventory_lock.sql` | Core Entities | Alters: products; Funcs: reserve_inventory | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 5 | `14.0_storage_scouting_images.sql` | Core Entities | Alters: arbiter_decisions, products | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 6 | `15.0_batch3_gps_audit.sql` | Triggers & Audits | Tables: farmers; Alters: disease_detections, arbiter_decisions, farmers | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100005_consolidated_triggers.sql` | INCLUDE |
| 7 | `15.0_customer_gps.sql` | Core Entities | Alters: customers | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 8 | `15.0_rls_and_webhook_table.sql` | RLS & Security | Tables: processed_webhooks; Alters: system_logs, arbiter_decisions, processed_webhooks, orders; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100003_consolidated_rls_policies.sql` | INCLUDE |
| 9 | `15.1_rate_limiting_and_security.sql` | RLS & Security | Tables: rate_limits; Alters: rate_limits; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100003_consolidated_rls_policies.sql` | INCLUDE |
| 10 | `16.0_farmer_product_lifecycle.sql` | Core Entities | Alters: products, farmers; Indexes: 2 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 11 | `17.0_payment_tracking.sql` | Financial & Ledgers | DML / Helper | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100002_consolidated_financial_ledgers.sql` | INCLUDE |
| 12 | `17.0_razorpay_support.sql` | Core Entities | Alters: orders; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 13 | `18.0_hybrid_search.sql` | Indexes & Search | Alters: intelligence_vault; Funcs: search_intel; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100001_consolidated_indexes.sql` | INCLUDE |
| 14 | `19.0_ecommerce_expert_upgrades.sql` | Core Entities | Alters: products, orders; Funcs: get_product_traceability | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 15 | `20.0_inventory_release_function.sql` | Functions & RPC | Funcs: release_inventory | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100004_consolidated_rpc_functions.sql` | INCLUDE |
| 16 | `21.0_atomic_checkout_transaction.sql` | Functions & RPC | Funcs: process_checkout | 🔁 | Yes (Verified) | 2026-08-18 | Yes (Superseded by 58.0 / Hardened) | `20260818100004_consolidated_rpc_functions.sql` | INCLUDE (Use hardened version) |
| 17 | `22.0_checkout_idempotency.sql` | Functions & RPC | Tables: checkout_idempotency; Funcs: cleanup_idempotency_keys; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100004_consolidated_rpc_functions.sql` | INCLUDE |
| 18 | `23.0_rbac_roles.sql` | RLS & Security | Tables: profiles; Alters: profiles; Funcs: get_user_role, handle_new_user, preserve_profile_role | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100003_consolidated_rls_policies.sql` | INCLUDE |
| 19 | `26.0_consume_session.sql` | Functions & RPC | Funcs: consume_scan_session | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100004_consolidated_rpc_functions.sql` | INCLUDE |
| 20 | `27.0_idempotent_trust.sql` | Core Entities | Alters: arbiter_decisions | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 21 | `28.0_farmer_profiles_upgrade.sql` | Core Entities | Alters: farmers | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 22 | `29.0_whisper_storage.sql` | Core Entities | Alters: arbiter_decisions | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 23 | `30.0_product_trust_metadata.sql` | Core Entities | Alters: products | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 24 | `31.0_atomic_rate_limiter.sql` | Core Entities | Funcs: check_rate_limit, refund_rate_limit | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 25 | `32.0_product_traceability_link.sql` | Core Entities | Alters: products | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 26 | `33.0_production_hardening_fixes.sql` | Core Entities | Alters: products | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 27 | `34.0_simulation_seed.sql` | Core Entities | DML / Helper | ✅ | Yes (Verified) | 2026-08-04 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 28 | `35.0_listing_readiness_rules.sql` | Core Entities | Tables: listing_readiness_rules; Funcs: evaluate_listing_readiness | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 29 | `36.0_reviewer_workflow.sql` | Core Entities | Tables: scan_reviews; Alters: arbiter_decisions, scan_reviews; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 30 | `37.0_dispute_linkage.sql` | Core Entities | Tables: disputes; Alters: disputes; Indexes: 3 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 31 | `37.1_disputes_reason_code_backfill.sql` | Financial & Ledgers | Alters: disputes | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100002_consolidated_financial_ledgers.sql` | INCLUDE |
| 32 | `38.0_arbiter_trust_fields.sql` | Core Entities | Alters: arbiter_decisions | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 33 | `39.0_payment_verify_status.sql` | Financial & Ledgers | Funcs: expire_unpaid_orders | ✅ | **FALSE — never carried (GAP-6, see note †)** | 2026-07-15 | No | `20260913000000_expire_unpaid_orders.sql` (recreated 2026-09-13) | **FIXED** |
| 34 | `40.0_dispute_sla.sql` | Core Entities | Alters: disputes; Funcs: escalate_sla_breached_disputes | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 35 | `41.0_global_multi_tenancy.sql` | Core Entities | Tables: cluster_members, clusters; Alters: products, farmers, arbiter_decisions, orders, disputes; Indexes: 3 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 36 | `42.0_missing_schema_columns.sql` | Core Entities | Alters: arbiter_decisions, products | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 37 | `43.0_missing_indexes.sql` | Indexes & Search | Indexes: 8 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100001_consolidated_indexes.sql` | INCLUDE |
| 38 | `44.0_db_constraints.sql` | Core Entities | Alters: products; Funcs: prevent_wallet_modification | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 39 | `45.0_postgis_geocache.sql` | Vault & Geo | Alters: geo_cache; Funcs: find_nearby_cache; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100006_consolidated_search_and_vault.sql` | INCLUDE |
| 40 | `46.0_vault_partitioning.sql` | Vault & Geo | Tables: iv_2026_08, intelligence_vault_partitioned, iv_2026_06, iv_2026_07; Indexes: 3 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100006_consolidated_search_and_vault.sql` | INCLUDE |
| 41 | `47.0_farmer_payout_and_expenses.sql` | Financial & Ledgers | Tables: farm_expenses; Alters: farm_expenses, farmers | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100002_consolidated_financial_ledgers.sql` | INCLUDE |
| 42 | `48.0_batch1_fixes.sql` | Core Entities | Alters: orders | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 43 | `49.0_create_intelligence_vault.sql` | Vault & Geo | Tables: intelligence_vault; Alters: intelligence_vault; Indexes: 6 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100006_consolidated_search_and_vault.sql` | INCLUDE |
| 44 | `50.0_enable_semantic_search.sql` | Vault & Geo | Alters: intelligence_vault; Funcs: match_knowledge; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100006_consolidated_search_and_vault.sql` | INCLUDE |
| 45 | `51.0_multi_plot_migration.sql` | Core Entities | Tables: farm_plots; Alters: farm_plots | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 46 | `52.0_cod_payment_tracking.sql` | Financial & Ledgers | Alters: orders; Funcs: update_orders_updated_at; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-19 | No | `20260818100002_consolidated_financial_ledgers.sql` | INCLUDE |
| 47 | `53.0_platform_expenses_pnl.sql` | Financial & Ledgers | Tables: platform_expenses; Alters: platform_expenses; Indexes: 2 | ✅ | Yes (Verified) | 2026-07-19 | No | `20260818100002_consolidated_financial_ledgers.sql` | INCLUDE |
| 48 | `54.0_enable_rls_critical_tables.sql` | RLS & Security | Alters: customers, wallet_transactions, orders, wallets, order_items, disputes | ✅ | Yes (Verified) | 2026-07-25 | No | `20260818100003_consolidated_rls_policies.sql` | INCLUDE |
| 49 | `55.0_family_members.sql` | Core Entities | Tables: family_members; Alters: family_members; Indexes: 1 | ✅ | Yes (Verified) | 2026-08-04 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 50 | `58.0_discount_codes.sql` | Financial & Ledgers | Tables: discount_code_uses, discount_codes; Funcs: validate_discount, process_checkout | 🔁 | Yes (Verified) | 2026-08-07 | Yes (Supersedes 21.0 process_checkout) | `20260818100002_consolidated_financial_ledgers.sql` | INCLUDE |
| 51 | `59.0_fulltext_search.sql` | Indexes & Search | Alters: products; Funcs: products_search_vector_trigger; Indexes: 1 | ✅ | Yes (Verified) | 2026-08-04 | No | `20260818100001_consolidated_indexes.sql` | INCLUDE |
| 52 | `60.0_cancel_order_rpc.sql` | Functions & RPC | Funcs: cancel_order_and_restore_stock | ✅ | Yes (Verified) | 2026-08-07 | No | `20260818100004_consolidated_rpc_functions.sql` | INCLUDE |
| 53 | `61.0_storage_rls.sql` | RLS & Security | Alters: storage | ✅ | Yes (Verified) | 2026-08-12 | No | `20260818100003_consolidated_rls_policies.sql` | INCLUDE |
| 54 | `63.0_security_advisor_remediation.sql` | RLS & Security | Alters: scouting_logs, biological_formulas, distillation_pairs, execution_runs, platform_expenses | ✅ | Yes (Verified) | 2026-08-17 | No | `20260818100003_consolidated_rls_policies.sql` | INCLUDE |
| 55 | `8.1_create_farmers.sql` | Core Entities | Tables: farmers; Alters: farmers | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 56 | `8.2_update_detections.sql` | Core Entities | Alters: disease_detections | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100000_consolidated_core_entities.sql` | INCLUDE |
| 57 | `9.0_create_geo_cache.sql` | Vault & Geo | Tables: geo_cache; Alters: geo_cache; Funcs: purge_expired_geo_cache, find_nearby_cache; Indexes: 4 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100006_consolidated_search_and_vault.sql` | INCLUDE |
| 58 | `9.1_fix_knowledge_vault_embeddings.sql` | Vault & Geo | Alters: knowledge_vault; Funcs: match_knowledge; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100006_consolidated_search_and_vault.sql` | INCLUDE |
| 59 | `9.2_adaptive_embeddings.sql` | Vault & Geo | Alters: knowledge_vault; Funcs: match_knowledge, check_kb_scale; Indexes: 1 | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100006_consolidated_search_and_vault.sql` | INCLUDE |
| 60 | `9.3_embedding_safety_functions.sql` | Functions & RPC | Alters: knowledge_vault; Funcs: get_vector_dimension, get_embedding_column_info, check_kb_scale | ✅ | Yes (Verified) | 2026-07-15 | No | `20260818100004_consolidated_rpc_functions.sql` | INCLUDE |
| 61 | `batch1_fixes.sql` | Core Entities | Alters: orders | 🔁 | Yes (Verified) | 2026-07-15 | Yes (Duplicate unnumbered file) | `20260818100000_consolidated_core_entities.sql` | ARCHIVE |
| 62 | `create_intelligence_vault.sql` | Vault & Geo | Tables: intelligence_vault; Alters: intelligence_vault; Indexes: 6 | 🔁 | Yes (Verified) | 2026-07-15 | Yes (Duplicate unnumbered file) | `20260818100006_consolidated_search_and_vault.sql` | ARCHIVE |
| 63 | `enable_semantic_search.sql` | Vault & Geo | Alters: intelligence_vault; Funcs: match_knowledge; Indexes: 1 | 🔁 | Yes (Verified) | 2026-07-15 | Yes (Duplicate unnumbered file) | `20260818100006_consolidated_search_and_vault.sql` | ARCHIVE |
---

**† Row 33 correction (GAP-6, 2026-09-13):** the original matrix claimed
`39.0_payment_verify_status.sql` was verified-INCLUDEd into
`20260818100002_consolidated_financial_ledgers.sql` — it was not. No
consolidated file ever carried `expire_unpaid_orders`; the M-4 Phase-0
calibration run surfaced the absence when the payment-expiry cron's wrapped
RPC had nothing to call (docs/chaos/gap-register.md, GAP-6). Recreated by
`20260913000000_expire_unpaid_orders.sql` against the current state
vocabulary (the legacy body's `AWAITING_PAYMENT`/`PAYMENT_EXPIRED`/`EXPIRED`
literals exist in no current CHECK constraint and were not portable — the
recreation's header documents the full translation). Lesson applied: an
inventory row's "Verified" is a claim about file *contents*, and this
matrix's verification pass evidently checked names, not bodies — the P0-4
tripwire in `phase0-calibration.test.ts` now guards the whole class.
