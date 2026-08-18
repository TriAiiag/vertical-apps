# Duplicate Resolution Decision Log

> **Complete inventory of all duplicated functions, tables, and scripts discovered across the 63 SQL files.**

---

### DR-001: Duplicate Unnumbered Scripts
**Files Involved**:
- `batch1_fixes.sql` ⟷ `48.0_batch1_fixes.sql`
- `create_intelligence_vault.sql` ⟷ `49.0_create_intelligence_vault.sql`
- `enable_semantic_search.sql` ⟷ `50.0_enable_semantic_search.sql`

**Resolution**: Archive all 3 unnumbered files. The numbered versions (`48.0`, `49.0`, `50.0`) are canonical.
**Action**: Move unnumbered copies to `archived/`.

---

### DR-002: `process_checkout()` RPC
**Defined in scripts**:
- `21.0_atomic_checkout_transaction.sql` (Original checkout transaction, 9 parameters)
- `58.0_discount_codes.sql` (Extended checkout transaction with discount code validation, 13 parameters)

**Current Production Signature**:
`process_checkout(TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, JSONB, UUID)` and extended discount parameters.

**Resolution**: Consolidate into `20260818100004_consolidated_rpc_functions.sql`.
**Action**: Use dynamic `DO $$` block to drop all prior signatures, then create the unified checkout function incorporating the Group A hard stock guard (`WHERE available_quantity >= qty` + `GET DIAGNOSTICS ROW_COUNT`) and discount code validation.

---

### DR-003: `find_nearby_cache()` Geocache Search
**Defined in scripts**:
- `9.0_create_geo_cache.sql` (Initial coordinate bounding box search)
- `45.0_postgis_geocache.sql` (PostGIS-enabled spatial indexing using `ST_DWithin`)

**Resolution**: Use `45.0_postgis_geocache.sql` PostGIS version.
**Reason**: `45.0` uses native PostGIS geography spatial indexing (`idx_geo_cache_location_geog`), providing sub-millisecond geofencing queries for rural clusters.
**Action**: Include PostGIS version in `20260818100006_consolidated_search_and_vault.sql` with dynamic `DO $$` drop for legacy bounding box signatures.

---

### DR-004: `match_knowledge()` & Vector Embeddings
**Defined in scripts**:
- `9.1_fix_knowledge_vault_embeddings.sql`
- `9.2_adaptive_embeddings.sql`
- `50.0_enable_semantic_search.sql`
- `enable_semantic_search.sql`

**Resolution**: Use `9.2_adaptive_embeddings.sql` + `50.0_enable_semantic_search.sql` unified vector similarity match.
**Reason**: `9.2` introduces adaptive cosine similarity thresholds (`match_threshold FLOAT`) and category filtering.
**Action**: Include in `20260818100006_consolidated_search_and_vault.sql` with dynamic overload cleanup.

---

### DR-005: `check_kb_scale()` Embedding Safety Guard
**Defined in scripts**:
- `9.2_adaptive_embeddings.sql`
- `9.3_embedding_safety_functions.sql`

**Resolution**: Use `9.3_embedding_safety_functions.sql` version which adds partition size checks and fail-closed telemetry.
**Action**: Include in `20260818100006_consolidated_search_and_vault.sql`.
