-- LAYER 1: Auth Foundation

-- profiles: extends auth.users with app-level role
CREATE TABLE IF NOT EXISTS profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL DEFAULT 'customer'
                CHECK (role IN ('customer', 'farmer', 'admin', 'reviewer')),
  full_name   TEXT,
  phone       TEXT UNIQUE,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Auto-create profile row when user signs up
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO profiles (id, role, full_name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_app_meta_data->>'role', 'customer'),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.phone
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own profile" ON profiles;
CREATE POLICY "Own profile" ON profiles FOR ALL USING (auth.uid() = id);
DROP POLICY IF EXISTS "Service role" ON profiles;
CREATE POLICY "Service role" ON profiles USING (true) WITH CHECK (true);


-- LAYER 2: Farmers

CREATE TABLE IF NOT EXISTS farmers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name                TEXT NOT NULL,
  name_telugu         TEXT,
  phone               TEXT UNIQUE NOT NULL,
  farm_name           TEXT,
  language            TEXT DEFAULT 'Telugu',
  location            TEXT,
  lat                 DOUBLE PRECISION,
  lng                 DOUBLE PRECISION,
  area_acres          DOUBLE PRECISION,
  crop_preferences    TEXT[],
  planting_dates      JSONB DEFAULT '{}',
  auto_list_products  BOOLEAN DEFAULT true,
  is_verified         BOOLEAN DEFAULT false,
  trust_score         INTEGER DEFAULT 0 CHECK (trust_score BETWEEN 0 AND 100),
  payout_upi          TEXT,
  onboarded_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farmers_user_id ON farmers(user_id);
CREATE INDEX IF NOT EXISTS idx_farmers_phone ON farmers(phone);

ALTER TABLE farmers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Farmer owns record" ON farmers;
CREATE POLICY "Farmer owns record" ON farmers FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Service role farmers" ON farmers;
CREATE POLICY "Service role farmers" ON farmers USING (true) WITH CHECK (true);


-- LAYER 3: Products

CREATE TABLE IF NOT EXISTS products (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id           UUID NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  name_telugu         TEXT,
  description         TEXT,
  price_per_unit      INTEGER NOT NULL CHECK (price_per_unit > 0),  -- Paise
  team_price          INTEGER,
  unit                TEXT DEFAULT 'kg',
  available_quantity  NUMERIC(10,2) DEFAULT 0,
  stock_available     BOOLEAN DEFAULT true,
  is_active           BOOLEAN DEFAULT false,
  is_price_surged     BOOLEAN DEFAULT false,
  surge_reason        TEXT,
  category            TEXT,
  verification_images TEXT[],
  market_grade        TEXT DEFAULT 'A',
  lat                 DOUBLE PRECISION,
  lng                 DOUBLE PRECISION,
  location_verified   BOOLEAN DEFAULT false,    -- DPDP: serve boolean not raw GPS to clients
  last_scan_at        TIMESTAMPTZ,
  last_decision_id    UUID,
  ndmi                NUMERIC(5,4),
  nitrogen_status     TEXT,
  acoustic_note       TEXT,
  image               TEXT,
  image_alt           TEXT,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_farmer_id ON products(farmer_id);
CREATE INDEX IF NOT EXISTS idx_products_is_active ON products(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_products_last_scan ON products(last_scan_at DESC);


-- LAYER 4: Customers

CREATE TABLE IF NOT EXISTS customers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name           TEXT NOT NULL,
  phone_number        TEXT NOT NULL UNIQUE,
  email               TEXT,
  address             TEXT,
  area                TEXT,
  neighborhood_pod    TEXT,
  status              TEXT DEFAULT 'active' CHECK (status IN ('active','inactive','blocked')),
  total_orders        INTEGER DEFAULT 0,
  total_spent         INTEGER DEFAULT 0,    -- Paise
  loyalty_points      INTEGER DEFAULT 0,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone_number);
CREATE INDEX IF NOT EXISTS idx_customers_user_id ON customers(user_id);
CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(status);

-- 🔑 CHESS MOVE 4→5: When guest customer creates account via OTP,
-- link their user_id to existing customer record using phone number.
-- ALL past orders automatically appear in /account. Zero migration.
CREATE OR REPLACE FUNCTION link_customer_to_auth()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NEW.role = 'customer' AND NEW.phone IS NOT NULL THEN
    UPDATE customers
    SET user_id = NEW.id, updated_at = NOW()
    WHERE phone_number = NEW.phone AND user_id IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_customer_profile_created ON profiles;
CREATE TRIGGER on_customer_profile_created
  AFTER INSERT ON profiles
  FOR EACH ROW EXECUTE FUNCTION link_customer_to_auth();


-- LAYER 5: Orders (Core Revenue Table)

CREATE TABLE IF NOT EXISTS orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id         UUID REFERENCES customers(id) ON DELETE SET NULL,
  customer_name       TEXT NOT NULL,
  customer_phone      TEXT NOT NULL,
  customer_address    TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'PENDING_HARVEST'
                        CHECK (status IN (
                          'PENDING_HARVEST','HARVESTED','OUT_FOR_DELIVERY',
                          'COMPLETED','CANCELLED'
                        )),
  total_amount        INTEGER NOT NULL,          -- Paise
  farmer_tip          INTEGER DEFAULT 0,
  eco_packaging_fee   INTEGER DEFAULT 5000,      -- ₹50
  payment_method      TEXT DEFAULT 'COD'
                        CHECK (payment_method IN ('COD','RAZORPAY')),
  payment_status      TEXT DEFAULT 'COD_PENDING'
                        CHECK (payment_status IN (
                          'COD_PENDING','COD_PAID','PENDING','PAID','FAILED','REFUNDED'
                        )),
  razorpay_order_id   TEXT,
  razorpay_payment_id TEXT,
  cluster_id          UUID,
  delivery_type       TEXT DEFAULT 'HOME_DELIVERY',
  request_ip          TEXT,
  idempotency_key     TEXT UNIQUE,
  receipt_token       TEXT,
  week_start          DATE,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_phone ON orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_week_start ON orders(week_start);

-- Auto-compute week_start for farmer's weekly_orders count
CREATE OR REPLACE FUNCTION set_order_week_start()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.week_start := DATE_TRUNC('week', COALESCE(NEW.created_at, NOW()))::DATE;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_set_week_start ON orders;
CREATE TRIGGER orders_set_week_start
  BEFORE INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION set_order_week_start();


-- LAYER 6: Order Items

CREATE TABLE IF NOT EXISTS order_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id    UUID REFERENCES products(id) ON DELETE SET NULL,
  product_name  TEXT NOT NULL,
  quantity      NUMERIC(10,2) NOT NULL,
  price_locked  INTEGER NOT NULL,    -- Paise, locked at time of order
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items(product_id);


-- LAYER 7: Checkout Idempotency + The Atomic RPC

-- Prevents double-orders on double-click
CREATE TABLE IF NOT EXISTS checkout_idempotency (
  key         TEXT PRIMARY KEY,
  response    JSONB NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 200,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  expires_at  TIMESTAMPTZ DEFAULT NOW() + INTERVAL '24 hours'
);

-- THE MOST CRITICAL PIECE: Atomic checkout transaction
CREATE OR REPLACE FUNCTION process_checkout(
  p_customer_name     TEXT,
  p_customer_phone    TEXT,
  p_customer_address  TEXT,
  p_total_amount      INTEGER,
  p_farmer_tip        INTEGER DEFAULT 0,
  p_razorpay_order_id TEXT DEFAULT NULL,
  p_request_ip        TEXT DEFAULT NULL,
  p_cluster_id        UUID DEFAULT NULL,
  p_payment_method    TEXT DEFAULT 'COD',
  p_payment_status    TEXT DEFAULT 'COD_PENDING',
  p_idempotency_key   TEXT DEFAULT NULL,
  p_discount_code     TEXT DEFAULT NULL,
  p_items             JSONB DEFAULT '[]'::JSONB
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_customer_id UUID;
  v_order_id    UUID;
  v_item        JSONB;
  v_product_id  UUID;
  v_qty         NUMERIC;
  v_rows_updated INTEGER := 0;
BEGIN
  -- 1. Upsert customer (phone = identity)
  INSERT INTO customers (full_name, phone_number, address, status)
  VALUES (p_customer_name, p_customer_phone, p_customer_address, 'active')
  ON CONFLICT (phone_number) DO UPDATE
    SET full_name    = EXCLUDED.full_name,
        address      = COALESCE(EXCLUDED.address, customers.address),
        total_orders = customers.total_orders + 1,
        total_spent  = customers.total_spent + p_total_amount,
        updated_at   = NOW()
  RETURNING id INTO v_customer_id;

  -- 2. Create order
  INSERT INTO orders (
    customer_id, customer_name, customer_phone, customer_address,
    total_amount, farmer_tip, razorpay_order_id, request_ip,
    cluster_id, payment_method, payment_status, idempotency_key
  ) VALUES (
    v_customer_id, p_customer_name, p_customer_phone, p_customer_address,
    p_total_amount, p_farmer_tip, p_razorpay_order_id, p_request_ip,
    p_cluster_id, p_payment_method, p_payment_status, p_idempotency_key
  )
  RETURNING id INTO v_order_id;

  -- 3. Insert items + decrement stock atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := NULLIF(v_item->>'product_id', '')::UUID;
    v_qty := (v_item->>'quantity')::NUMERIC;

    -- 🛡️ QUANTITY GUARD (C-2): Prevent stock inflation via negative/fractional quantities
    IF v_qty IS NULL OR v_qty <= 0 OR v_qty != FLOOR(v_qty) THEN
      RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be a positive integer';
    END IF;

    INSERT INTO order_items (order_id, product_id, product_name, quantity, price_locked)
    VALUES (
      v_order_id,
      v_product_id,
      v_item->>'name',
      v_qty,
      (v_item->>'price_locked')::INTEGER
    );

    IF v_product_id IS NOT NULL THEN
      UPDATE products
      SET available_quantity = available_quantity - v_qty,
          stock_available    = (available_quantity - v_qty) > 0,
          updated_at         = NOW()
      WHERE id = v_product_id
        AND available_quantity >= v_qty;

      GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
      IF v_rows_updated = 0 THEN
        RAISE EXCEPTION 'OUT_OF_STOCK: Insufficient stock for product %', v_product_id;
      END IF;
    END IF;
  END LOOP;

  RETURN v_order_id;
END;
$$;


-- LAYER 8: Remaining Tables

-- Neighbourhood buying clusters
CREATE TABLE IF NOT EXISTS clusters (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL UNIQUE,
  city              TEXT,
  fuzzy_name_match  TEXT[],
  is_active         BOOLEAN DEFAULT true,
  min_members       INTEGER DEFAULT 3,
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- Weekly orders (VIEW — derived from orders, no storage cost)
CREATE OR REPLACE VIEW weekly_orders AS
SELECT
  o.id,
  o.customer_id,
  o.customer_name,
  o.customer_phone,
  o.customer_address,
  o.total_amount,
  o.status,
  o.week_start,
  o.created_at,
  (
    SELECT jsonb_agg(jsonb_build_object('product_name', oi.product_name, 'qty_kg', oi.quantity))
    FROM order_items oi WHERE oi.order_id = o.id
  ) AS items,
  o.cluster_id AS delivery_city
FROM orders o
WHERE o.status != 'CANCELLED';

-- Farmer notifications
CREATE TABLE IF NOT EXISTS farmer_notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id   UUID NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  type        TEXT NOT NULL DEFAULT 'system',
  title       TEXT NOT NULL,
  message     TEXT NOT NULL,
  is_read     BOOLEAN DEFAULT false,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_farmer_notifications ON farmer_notifications(farmer_id, is_read);

-- AI trust verification decisions
CREATE TABLE IF NOT EXISTS arbiter_decisions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id     UUID NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  product_id    UUID REFERENCES products(id) ON DELETE SET NULL,
  final_status  TEXT NOT NULL DEFAULT 'PENDING',
  confidence    INTEGER DEFAULT 0 CHECK (confidence BETWEEN 0 AND 100),
  metadata      JSONB,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_arbiter_farmer ON arbiter_decisions(farmer_id, created_at DESC);

-- P&L expense tracking
CREATE TABLE IF NOT EXISTS platform_expenses (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category     TEXT NOT NULL,
  description  TEXT,
  amount       INTEGER NOT NULL,    -- Paise
  expense_date DATE DEFAULT CURRENT_DATE,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- Rate limits (per-IP, per-endpoint)
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  count        INTEGER DEFAULT 0,
  window_start TIMESTAMPTZ DEFAULT NOW()
);

-- Sovereign farm plots (GPS boundaries from Fence Walker)
CREATE TABLE IF NOT EXISTS sovereign_plots (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id   UUID NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  coordinates JSONB NOT NULL,
  area_acres  NUMERIC(10,4),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- AI scan sessions
CREATE TABLE IF NOT EXISTS scan_sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id   UUID REFERENCES farmers(id) ON DELETE CASCADE,
  product_id  UUID REFERENCES products(id) ON DELETE SET NULL,
  scan_type   TEXT DEFAULT 'crop',
  image_urls  TEXT[],
  ai_result   JSONB,
  status      TEXT DEFAULT 'pending',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Disease detections (from scan sessions)
CREATE TABLE IF NOT EXISTS disease_detections (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_session_id UUID REFERENCES scan_sessions(id) ON DELETE CASCADE,
  farmer_id       UUID REFERENCES farmers(id) ON DELETE CASCADE,
  disease_name    TEXT,
  confidence      NUMERIC(5,2),
  severity        TEXT,
  recommendation  TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- AI companion chat history
CREATE TABLE IF NOT EXISTS advisory_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id   UUID REFERENCES farmers(id) ON DELETE CASCADE,
  message     TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('user','assistant')),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Knowledge base
CREATE TABLE IF NOT EXISTS knowledge_vault (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT NOT NULL,
  content     TEXT NOT NULL,
  category    TEXT,
  tags        TEXT[],
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Biological formulas
CREATE TABLE IF NOT EXISTS biological_formulas (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  ingredients JSONB,
  use_case    TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Admin simulation sandbox
CREATE TABLE IF NOT EXISTS simulation_state (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key         TEXT UNIQUE NOT NULL,
  value       JSONB,
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Scan reviews (human review of AI decisions)
CREATE TABLE IF NOT EXISTS scan_reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id     UUID REFERENCES scan_sessions(id) ON DELETE CASCADE,
  reviewer_id UUID REFERENCES auth.users(id),
  verdict     TEXT,
  notes       TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Scouting logs (field notes)
CREATE TABLE IF NOT EXISTS scouting_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id   UUID REFERENCES farmers(id) ON DELETE CASCADE,
  note        TEXT,
  images      TEXT[],
  location    JSONB,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
