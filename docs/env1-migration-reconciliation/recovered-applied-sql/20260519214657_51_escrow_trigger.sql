-- RECOVERED: applied SQL for remote-ledger entry 20260519214657 (ledger name: 51_escrow_trigger)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Jayeone OS: Escrow Automatic Trigger (v51.0)
-- This trigger captures paid orders and populates the immutable double-entry ledger.

CREATE OR REPLACE FUNCTION process_order_escrow_hold()
RETURNS TRIGGER AS $$
DECLARE
    item_record RECORD;
    v_item_total NUMERIC;
    v_tip_allocated BOOLEAN := false;
BEGIN
    -- Only trigger when payment_status transitions to PAID
    IF NEW.payment_status = 'PAID' AND (OLD.payment_status IS DISTINCT FROM 'PAID' OR OLD.payment_status IS NULL) THEN
        -- Loop over all items in the order to split payout to respective farmers
        FOR item_record IN
            SELECT oi.quantity, oi.price_locked, p.farmer_id
            FROM public.order_items oi
            JOIN public.products p ON oi.product_id = p.id
            WHERE oi.order_id = NEW.id
        LOOP
            v_item_total := item_record.quantity * item_record.price_locked;
            
            -- Insert the escrow hold record for the farmer (double-entry hold)
            INSERT INTO public.wallet_ledgers (
                farmer_id,
                order_id,
                amount,
                transaction_type,
                scheduled_release_at
            ) VALUES (
                item_record.farmer_id,
                NEW.id,
                v_item_total,
                'ESCROW_HOLD',
                NOW() + INTERVAL '48 hours'
            );

            -- Allocate the farmer tip to the first farmer in the order
            IF NEW.farmer_tip > 0 AND NOT v_tip_allocated THEN
                INSERT INTO public.wallet_ledgers (
                    farmer_id,
                    order_id,
                    amount,
                    transaction_type,
                    scheduled_release_at
                ) VALUES (
                    item_record.farmer_id,
                    NEW.id,
                    NEW.farmer_tip,
                    'FARMER_TIP_CREDIT',
                    NOW() + INTERVAL '48 hours'
                );
                v_tip_allocated := true;
            END IF;
        END LOOP;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop trigger if exists to prevent duplication
DROP TRIGGER IF EXISTS trg_orders_escrow_hold ON public.orders;

-- Create the trigger
CREATE TRIGGER trg_orders_escrow_hold
AFTER UPDATE ON public.orders
FOR EACH ROW
EXECUTE FUNCTION process_order_escrow_hold();

COMMENT ON FUNCTION process_order_escrow_hold() IS
  'Trigger function to atomically create escrow holdings when payment transitions to PAID.';
