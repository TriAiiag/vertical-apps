-- ================================================================
-- Migration: Razorpay Integration Support
-- Added to track payment status and external order IDs
-- ================================================================

ALTER TABLE orders 
ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'PENDING';

-- Index for fast lookup in Webhook handler
CREATE INDEX IF NOT EXISTS idx_orders_razorpay_order_id ON orders(razorpay_order_id);
