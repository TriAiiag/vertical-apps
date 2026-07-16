-- Jayeone OS: Atomic Inventory Management
-- Migration to add stock tracking and row-level locking for checkout

-- 1. Add available_quantity to products
ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS available_quantity INTEGER DEFAULT 1000;

-- 2. Create the atomic inventory reservation function
-- This function uses 'FOR UPDATE' to lock the row during the transaction,
-- preventing race conditions where two checkouts buy the same stock simultaneously.
CREATE OR REPLACE FUNCTION reserve_inventory(
    p_product_id UUID,
    p_quantity INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public -- Runs with elevated privileges to update products table
AS $$
DECLARE
    v_available INTEGER;
BEGIN
    -- 🛡️ ROW-LEVEL LOCK: Ensure no other transaction can modify this product until we are done.
    SELECT available_quantity INTO v_available
    FROM products
    WHERE id = p_product_id
    FOR UPDATE;

    -- Check if product exists and has enough stock
    IF v_available IS NULL OR v_available < p_quantity THEN
        RETURN FALSE; -- Insufficient stock or invalid product
    END IF;

    -- Atomic decrement
    UPDATE products
    SET available_quantity = available_quantity - p_quantity
    WHERE id = p_product_id;

    RETURN TRUE;
END;
$$;
