-- ==========================================
-- 🚛 PHASE 3: LOGISTICS SCHEDULER (The "Village Truck")
-- ==========================================

-- 1. Delivery Slots
-- Tracks physical truck schedules for village-level aggregation
CREATE TABLE IF NOT EXISTS delivery_slots (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    village_id TEXT, -- e.g., 'medak_sector_4'
    departure_date DATE NOT NULL,
    cutoff_time TIMESTAMP WITH TIME ZONE NOT NULL, -- When Group Buys must close
    max_capacity_kg FLOAT8,
    current_load_kg FLOAT8 DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 2. Link Group Buy Orders to Slots
-- This allows the PDD card to pull dynamic expires_at from the nearest cutoff
ALTER TABLE group_buy_orders 
ADD COLUMN IF NOT EXISTS slot_id UUID REFERENCES delivery_slots(id);

-- DUMMY SLOT FOR TESTING
INSERT INTO delivery_slots (village_id, departure_date, cutoff_time, max_capacity_kg)
VALUES ('medak_sector_4', '2026-03-05', (NOW() + INTERVAL '48 hours'), 500.00);

-- ==========================================
-- 💳 FINANCIAL SETTLEMENT LAYER (Draft)
-- ==========================================

-- Wallet balances for automatic splits (95/3/2)
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS total_earnings DECIMAL(10,2) DEFAULT 0.00;
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS pending_earnings DECIMAL(10,2) DEFAULT 0.00;

-- 3. AUTOMATIC SETTLEMENT FUNCTION (Atomic Split)
-- Logic provided by Lead AI Engineer/CEO
CREATE OR REPLACE FUNCTION settle_order_funds()
RETURNS TRIGGER AS $$
DECLARE
    order_total DECIMAL;
    farmer_wallet_id UUID;
    ambassador_wallet_id UUID;
    actual_farmer_id UUID;
    current_farmer_status TEXT;
    system_ambassador_id UUID := '00000000-0000-0000-0000-000000000000'; -- Jayeone HQ Placeholder
BEGIN
    -- Only trigger when status moves to 'DELIVERED'
    IF (NEW.status = 'DELIVERED' AND OLD.status != 'DELIVERED') THEN
        order_total := NEW.total_amount;

        -- 1. Identify Farmer and Ambassador
        -- Find the farmer linked to the products in this order
        SELECT p.farmer_id::UUID INTO actual_farmer_id
        FROM order_items oi
        JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id = NEW.id
        LIMIT 1;

        -- Get farmer's verification status (CEO Law: Blacklist Protection)
        SELECT status INTO current_farmer_status 
        FROM farmer_verification 
        WHERE farmer_id = actual_farmer_id;

        -- Get Farmer Wallet
        SELECT id INTO farmer_wallet_id FROM wallets WHERE customer_id = actual_farmer_id;
        
        -- Find ambassador linked to this cluster
        SELECT w.id INTO ambassador_wallet_id 
        FROM wallets w
        JOIN neighborhood_clusters nc ON nc.ambassador_id = w.customer_id
        JOIN group_buy_orders gbo ON gbo.cluster_id = nc.id
        WHERE gbo.order_id = NEW.id
        LIMIT 1;

        -- DAY ZERO FALLBACK: If no ambassador, pay to Jayeone HQ System Wallet
        IF ambassador_wallet_id IS NULL THEN
            SELECT id INTO ambassador_wallet_id FROM wallets WHERE customer_id = system_ambassador_id;
        END IF;

        -- 2. THE ATOMIC SPLIT (95/3/2)
        
        -- AMBASSADOR PAYOUT (2%)
        IF ambassador_wallet_id IS NOT NULL THEN
            UPDATE wallets SET total_earnings = total_earnings + (order_total * 0.02) 
            WHERE id = ambassador_wallet_id;
            
            INSERT INTO wallet_transactions (wallet_id, amount, transaction_type, reference_order_id, description)
            VALUES (ambassador_wallet_id, (order_total * 0.02), 'AMBASSADOR_REWARD', NEW.id, 
                CASE WHEN ambassador_wallet_id = (SELECT id FROM wallets WHERE customer_id = system_ambassador_id) 
                THEN '2% System Logistics Fee (No Local Ambassador)' 
                ELSE '2% Logistics reward for delivery' END);
        END IF;

        -- FARMER PAYOUT (95%) - PROTECTED BY BLACKLIST LAW
        IF current_farmer_status = 'blacklisted' THEN
            -- Record Frozen Funds
            INSERT INTO wallet_transactions (wallet_id, amount, transaction_type, reference_order_id, description)
            VALUES (farmer_wallet_id, 0, 'SETTLEMENT_FROZEN', NEW.id, '95% Payout Frozen: Farmer is Blacklisted for Quality Audit');
        ELSE
            IF farmer_wallet_id IS NOT NULL THEN
                UPDATE wallets SET total_earnings = total_earnings + (order_total * 0.95) 
                WHERE id = farmer_wallet_id;

                INSERT INTO wallet_transactions (wallet_id, amount, transaction_type, reference_order_id, description)
                VALUES (farmer_wallet_id, (order_total * 0.95), 'FARMER_PAYOUT', NEW.id, '95% Settlement for delivery');
            END IF;
        END IF;

        -- Jayeone OS (3%) - Retained by system automatically
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER on_order_delivered
AFTER UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION settle_order_funds();
