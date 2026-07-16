-- ==============================================================================
-- TRIAIIAG JAYEONE OS - PHASE 4.1: THE FARMER'S DAILY PULSE
-- ==============================================================================

-- 1. Harvest Logs Table (Phase 4.2 Preview)
-- Tracks individual harvest batches with proof of purity and vitality scores
CREATE TABLE IF NOT EXISTS harvest_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    farmer_id UUID NOT NULL,               -- Link to farm tenant
    product_id UUID REFERENCES products(id),
    video_url TEXT,                        -- 15-second Proof of Purity clip
    vitality_score JSONB DEFAULT '{}'::jsonb, -- Housing '4 Judges' (Vigour, Color, Purity, Essence)
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 2. Daily Harvest Summary Function
-- Aggregates all pending harvest needs for the current day's truck departure
CREATE OR REPLACE FUNCTION get_daily_harvest_summary(input_farmer_id UUID)
RETURNS TABLE (
    product_name TEXT,
    total_qty DECIMAL,
    unit_type TEXT,
    order_count BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        p.name as product_name,
        SUM(oi.quantity) as total_qty,
        p.unit_type,
        COUNT(DISTINCT o.id) as order_count
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN products p ON p.id = oi.product_id
    -- Link via group buy orders to find the delivery slot
    JOIN group_buy_orders gbo ON gbo.order_id = o.id
    JOIN delivery_slots ds ON ds.id = gbo.slot_id
    WHERE p.farmer_id::UUID = input_farmer_id
    AND DATE(ds.departure_date) = CURRENT_DATE
    AND o.status = 'PENDING_HARVEST'
    GROUP BY p.name, p.unit_type;
END;
$$ LANGUAGE plpgsql;

-- 3. Batch Dispatch Notification Helper (Draft Logic)
-- This view helps fetch all customers for a specific cluster to trigger bulk WhatsApp
CREATE OR REPLACE VIEW cluster_dispatch_list AS
SELECT 
    nc.id as cluster_id,
    nc.cluster_name,
    c.phone_number as customer_phone,
    c.full_name as customer_name,
    o.id as order_id
FROM neighborhood_clusters nc
JOIN group_buy_orders gbo ON gbo.cluster_id = nc.id
JOIN orders o ON o.id = gbo.order_id
JOIN customers c ON c.id = o.customer_id
WHERE o.status = 'PENDING_HARVEST' OR o.status = 'HARVESTED';
