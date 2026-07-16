-- ==========================================
-- 🛡️ SOCIAL BAZAAR & TRANSACTION ENGINE (Phase 2.6)
-- ==========================================

-- 1. Neighborhood Clusters
-- Groups customers by their gated community or apartment for logistics efficiency
CREATE TABLE IF NOT EXISTS neighborhood_clusters (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,                     -- e.g., "MyHome Jewel", "Aparna Sarovar"
    fuzzy_name_match TEXT[],                -- Keywords for fuzzy clustering logic in code
    active_orders_count INTEGER DEFAULT 0,  -- Threshold to unlock team price
    ambassador_id UUID REFERENCES customers(id), -- The assigned Ambassador (Logistics Lead)
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 2. Group Buy Orders (PDD Style)
-- Tracks orders that are part of a neighborhood batch
CREATE TABLE IF NOT EXISTS group_buy_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
    cluster_id UUID REFERENCES neighborhood_clusters(id),
    expires_at TIMESTAMP WITH TIME ZONE DEFAULT (NOW() + INTERVAL '12 hours'),
    payment_status TEXT DEFAULT 'Escrow',   -- 'Escrow', 'Paid', 'Refunded'
    resolution_type TEXT DEFAULT 'pending', -- 'pending', 'refunded', 'upsold', 'completed'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 3. AUTOMATIC EXPIRATION TRIGGER
-- Logic provided by Lead AI Engineer for 'Refund vs Upsell' state transitions

CREATE OR REPLACE FUNCTION handle_group_buy_expiration()
RETURNS TRIGGER AS $$
BEGIN
    -- If time is up and the neighborhood cluster threshold wasn't hit
    IF (NEW.expires_at < NOW() AND NEW.payment_status = 'Escrow') THEN
        
        -- Logic: If 80% filled (3+ orders), prioritize the Upsell (Pay the difference to get it now)
        -- Otherwise, mark for Auto-Refund
        UPDATE group_buy_orders
        SET resolution_type = CASE 
            WHEN (SELECT active_orders_count FROM neighborhood_clusters WHERE id = NEW.cluster_id) >= 3 THEN 'upsell_offered'
            ELSE 'refund_initiated'
        END
        WHERE id = NEW.id;
        
    END IF;
    return NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER on_group_buy_expired
AFTER UPDATE OF expires_at ON group_buy_orders
FOR EACH ROW EXECUTE FUNCTION handle_group_buy_expiration();

-- DUMMY CLUSTER FOR TESTING
INSERT INTO neighborhood_clusters (name, fuzzy_name_match, active_orders_count)
VALUES ('MyHome Jewel', ARRAY['MyHome', 'Jewel', 'Miyapur'], 2);
