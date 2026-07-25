-- ==============================================================================
-- TRIAIIAG JAYEONE OS - PHASE 3 STOREFRONT SCHEMA
-- Run this entire script in your Supabase SQL Editor to instantly build the Storefront backend.
-- ==============================================================================

-- 1. Create the Products Table (The Video Catalog)
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,                   -- e.g., "Organic Tomatoes"
    description TEXT,                     -- e.g., "Harvested this Sunday. Pure natural farming."
    price_per_unit DECIMAL(10,2) NOT NULL,-- e.g., 50.00
    unit_type TEXT NOT NULL,              -- e.g., "kg", "bunch", "box"
    video_url TEXT,                       -- The URL to the Ghost Overlay/Proof video loop
    image_url TEXT,                       -- Fallback static image
    stock_available DECIMAL(10,2) DEFAULT 0, -- Available kilos for presale (Legacy name)
    available_quantity DECIMAL(10,2) DEFAULT 0, -- The source of truth for checkout locking
    farmer_id TEXT,                       -- Which farm this belongs to (for multi-tenant later)
    is_active BOOLEAN DEFAULT TRUE,
    category TEXT DEFAULT 'Vegetables',   -- e.g., 'Vegetables', 'Fruits', 'Groceries'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 2. Create the Customers Table (The CRM)
-- 🔧 PHASE 0 FIX: Column names corrected to match process_checkout RPC (21.0).
-- Previous schema documented phone_number/full_name/neighborhood_pod — but the
-- actual table (created by the RPC + 34.0 seed) uses name/phone/area.
-- This caused queries like `select('customers(full_name, phone_number)')` to
-- return nulls. Now matches reality.
CREATE TABLE customers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone TEXT UNIQUE NOT NULL,             -- Primary login/contact method via WhatsApp
    name TEXT NOT NULL,                     -- Customer full name
    area TEXT,                              -- e.g., "Gachibowli", "Narpala Cluster" (free-text delivery area)
    address TEXT,                           -- Full delivery address (free-text)
    status TEXT DEFAULT 'active',            -- 'active' | 'sleeping' | 'new'
    usual_order JSONB,                       -- e.g., [{"product":"Tomato","qty_kg":2}]
    notes TEXT,                              -- Admin notes about this customer
    last_ordered_at TIMESTAMP WITH TIME ZONE, -- Last order timestamp (for win-back campaigns)
    wallet_balance DECIMAL(10,2) DEFAULT 0.00,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 3. Create the Orders Table (The Cart Checkout)
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID REFERENCES customers(id) ON DELETE CASCADE,
    total_amount DECIMAL(10,2) NOT NULL,  -- Total cost including the Eco-Packaging fee
    status TEXT DEFAULT 'PENDING_HARVEST', -- States: PENDING_HARVEST, HARVESTED, OUT_FOR_DELIVERY, COMPLETED
    delivery_type TEXT DEFAULT 'HUB_PICKUP', -- HUB_PICKUP or HOME_DELIVERY
    eco_packaging_fee DECIMAL(10,2) DEFAULT 50.00, -- The transparent 50 rs box fee
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 4. Create the Order Items Table (Line Items linking Orders to Products)
CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE RESTRICT,
    quantity DECIMAL(10,2) NOT NULL,
    price_locked DECIMAL(10,2) NOT NULL,  -- The price they bought it at, preventing future price hikes
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- DUMMY DATA FOR PILOT LAUNCH TESTING
-- ==============================================================================

INSERT INTO products (name, description, price_per_unit, unit_type, video_url, stock_available, farmer_id, category)
VALUES 
('Organic Tomatoes', 'Zero chemical fertilizers used. Watch the 30-day timeline video.', 50.00, 'kg', 'https://www.w3schools.com/html/mov_bbb.mp4', 40.00, 'tenant_1_jayeone', 'Vegetables'),
('Fresh Spinach', 'Plucked at 5 AM. Guaranteed crispness. Grown with Neem spray.', 30.00, 'bunch', 'https://www.w3schools.com/html/mov_bbb.mp4', 100.00, 'tenant_1_jayeone', 'Vegetables'),
('White Brinjal', 'Rare heritage seed. Fully natural soil.', 80.00, 'kg', 'https://www.w3schools.com/html/mov_bbb.mp4', 20.00, 'tenant_1_jayeone', 'Vegetables');
