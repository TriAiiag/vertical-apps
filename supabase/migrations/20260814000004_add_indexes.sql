/*
 * ⚠️⚠️⚠️ CRITICAL PRODUCTION WARNING ⚠️⚠️⚠️
 * 
 * DO NOT RUN THIS FILE VIA `supabase db push` OR `supabase migration up` IN PRODUCTION!
 * 
 * Postgres strictly forbids `CREATE INDEX CONCURRENTLY` inside a transaction block.
 * The Supabase CLI wraps all migrations in a `BEGIN; ... COMMIT;` transaction.
 * If you run this via CLI in production, the deployment WILL FAIL and crash the pipeline.
 *
 * PRODUCTION PROCEDURE:
 * 1. Deploy the RPC functions (Migration 000003) normally via CI/CD.
 * 2. Copy the SQL statements below.
 * 3. Paste them directly into the Supabase Dashboard -> SQL Editor.
 * 4. Execute them manually during a low-traffic window (e.g., 2 AM IST).
 */

-- !!! DO NOT RUN THIS VIA `supabase db push` IN PRODUCTION !!!
-- It will fail because CREATE INDEX CONCURRENTLY cannot run inside a transaction.
-- Instead, copy the SQL below and execute it manually in the Supabase Dashboard SQL Editor.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_customer_created_at ON public.orders(customer_id, created_at DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_reviews_customer_created_at ON public.reviews(customer_id, created_at DESC);
