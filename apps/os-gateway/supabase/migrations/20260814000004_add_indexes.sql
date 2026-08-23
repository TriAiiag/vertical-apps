-- 20260814000004_add_indexes.sql
CREATE INDEX IF NOT EXISTS idx_orders_customer_created_at ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_created_at ON public.reviews(customer_id, created_at DESC);
