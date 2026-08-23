# Database Schema Drift Report

> **Comprehensive audit of schema differences between manual SQL scripts, tracked migrations, and code expectations.**

### 1. `wallet_ledgers` Untracked Table
- **Discovered In**: `44.0_db_constraints.sql` & `43.0_missing_indexes.sql`.
- **Status**: Table was originally defined in a manual script without being in `supabase/migrations/`.
- **Resolution**: Created tracked migration `20260811000000_wallet_ledgers.sql` and incorporated into `consolidated_financial_ledgers.sql`.

### 2. `search_vector` Column on `products`
- **Discovered In**: `59.0_fulltext_search.sql` vs `61.0_products_unit_rename.sql`.
- **Status**: `59.0` added `search_vector` manually, but trigger in `61.0` assumed it existed.
- **Resolution**: Created tracked migration `20260818000000_fulltext_search.sql` and incorporated into `consolidated_search_and_vault.sql`.

### 3. Missing `farmers` Columns in OTP Verification
- **Discovered In**: `api/auth/otp/verify/route.ts` vs `20260730000000_init_schema.sql`.
- **Status**: Route tried to insert `onboarding_completed` and `primary_crop` which were defined in `42.0_missing_schema_columns.sql` but not in baseline `init_schema.sql`.
- **Resolution**: Added `42.0` columns to `consolidated_core_entities.sql` and sanitized the OTP verify route.

### 4. Unnumbered Script Clones
- **Discovered In**: `batch1_fixes.sql`, `create_intelligence_vault.sql`, `enable_semantic_search.sql`.
- **Status**: Exact unversioned duplicates of numbered migration files.
- **Resolution**: Archived to prevent redundant execution.
