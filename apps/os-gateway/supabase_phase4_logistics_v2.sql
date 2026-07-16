-- ==============================================================================
-- TRIAIIAG JAYEONE OS - PHASE 4.3: SCALABLE LOGISTICS ARCHITECTURE
-- ==============================================================================

-- 1. Logistics Partners Table
-- This allows for unlimited 3PL or internal delivery partners
CREATE TABLE IF NOT EXISTS logistics_partners (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,                   -- e.g., "Village Truck", "Delhivery", "Dunzo"
    contact_info TEXT,
    is_external BOOLEAN DEFAULT FALSE,    -- FALSE = internal fleet, TRUE = 3rd party
    default_fee_structure JSONB DEFAULT '{}'::jsonb, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 2. Link Delivery Slots to Partners
ALTER TABLE delivery_slots 
ADD COLUMN IF NOT EXISTS partner_id UUID REFERENCES logistics_partners(id);

-- 3. INSERT DEFAULT PARTNER (Internal Village Truck)
INSERT INTO logistics_partners (name, contact_info, is_external)
VALUES ('Village Truck (Internal)', 'Farm HQ', FALSE)
ON CONFLICT DO NOTHING;

-- Link existing slots to the default partner
UPDATE delivery_slots SET partner_id = (SELECT id FROM logistics_partners WHERE name = 'Village Truck (Internal)' LIMIT 1)
WHERE partner_id IS NULL;

-- 4. AGNOSTIC HARVEST SUMMARY (Group by Partner)
-- Overwriting to include Partner Info
OR REPLACE FUNCTION get_daily_harvest_summary(input_farmer_id UUID)
RETURNS TABLE (
    partner_name TEXT,
    product_name TEXT,
    total_qty DECIMAL,
    unit_type TEXT,
    order_count BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        lp.name as partner_name,
        p.name as product_name,
        SUM(oi.quantity) as total_qty,
        p.unit_type,
        COUNT(DISTINCT o.id) as order_count
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN products p ON p.id = oi.product_id
    JOIN group_buy_orders gbo ON gbo.order_id = o.id
    JOIN delivery_slots ds ON ds.id = gbo.slot_id
    LEFT JOIN logistics_partners lp ON lp.id = ds.partner_id
    WHERE p.farmer_id::UUID = input_farmer_id
    AND DATE(ds.departure_date) = CURRENT_DATE
    AND o.status = 'PENDING_HARVEST'
    GROUP BY lp.name, p.name, p.unit_type;
END;
$$ LANGUAGE plpgsql;

-- 5. WEIGHT CORRECTION LOGIC
-- Adjusts the order total based on actual weight delivered
CREATE OR REPLACE FUNCTION adjust_order_weight(target_order_id UUID, target_product_id UUID, new_qty DECIMAL)
RETURNS VOID AS $$
DECLARE
    locked_price DECIMAL;
BEGIN
    -- 1. Fetch the locked price from order_items
    SELECT price_locked INTO locked_price 
    FROM order_items 
    WHERE order_id = target_order_id AND product_id = target_product_id;

    -- 2. Update the quantity in order_items
    UPDATE order_items 
    SET quantity = new_qty
    WHERE order_id = target_order_id AND product_id = target_product_id;

    -- 3. Recalculate and update the main order total
    -- Note: This ensures the 95/3/2 split trigger (settle_order_funds) 
    -- will use the CORRECT amount when status is moved to DELIVERED.
    UPDATE orders 
    SET total_amount = (
        SELECT SUM(quantity * price_locked) 
        FROM order_items 
        WHERE order_id = target_order_id
    ) + eco_packaging_fee
    WHERE id = target_order_id;
END;
$$ LANGUAGE plpgsql;
