CREATE TABLE IF NOT EXISTS coupon_reservations (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id    UUID NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  order_id     UUID,
  status       TEXT NOT NULL DEFAULT 'reserved'
               CHECK (status IN ('reserved', 'used', 'expired')),
  expires_at   TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 minutes'),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coupon_res_coupon ON coupon_reservations(coupon_id, status);
CREATE INDEX IF NOT EXISTS idx_coupon_res_expiry ON coupon_reservations(expires_at)
  WHERE status = 'reserved';

-- Add coupon_reservation_id to orders
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_reservation_id UUID REFERENCES coupon_reservations(id) ON DELETE SET NULL;
