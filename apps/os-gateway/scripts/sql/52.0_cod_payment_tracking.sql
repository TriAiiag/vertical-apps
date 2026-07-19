-- Jayeon OS: COD Payment Tracking (v52.0)
-- 🔧 FEATURE v9 #3: Add payment_method column + COD-specific status values.
--
-- PROBLEM:
--   The brother delivers ~40% of orders as cash-on-delivery (COD). These
--   orders currently sit as payment_status='PENDING' forever, even after
--   he collects cash. He tracks them in a notebook. There is no way to
--   distinguish "waiting for Razorpay" from "waiting for cash" from
--   "cash collected" in the database.
--
-- SOLUTION:
--   1. Add payment_method column ('RAZORPAY' | 'COD') — separates the
--      payment rail from the payment status.
--   2. Use existing payment_status column with new values:
--        - PENDING     (Razorpay: awaiting online payment)
--        - PAID        (Razorpay: payment captured)
--        - FAILED      (Razorpay: payment failed)
--        - COD_PENDING (COD: cash not yet collected)
--        - COD_PAID    (COD: cash collected by brother)
--   3. Backfill: existing PENDING orders default to payment_method='RAZORPAY'
--      (they were created by the Razorpay checkout flow).

ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'RAZORPAY';
UPDATE orders SET payment_method = 'RAZORPAY' WHERE payment_method IS NULL;

CREATE INDEX IF NOT EXISTS idx_orders_payment_method_status
  ON orders(payment_method, payment_status);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE OR REPLACE FUNCTION update_orders_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_orders_updated_at ON orders;
CREATE TRIGGER trg_orders_updated_at
    BEFORE UPDATE ON orders
    FOR EACH ROW
    EXECUTE FUNCTION update_orders_updated_at();
