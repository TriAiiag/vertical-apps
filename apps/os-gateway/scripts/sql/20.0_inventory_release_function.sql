-- Jayeone OS: Inventory rollback helper
-- Adds explicit stock release function for checkout failure compensation.

CREATE OR REPLACE FUNCTION release_inventory(
    p_product_id UUID,
    p_quantity INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RETURN FALSE;
    END IF;

    UPDATE products
    SET available_quantity = COALESCE(available_quantity, 0) + p_quantity
    WHERE id = p_product_id;

    RETURN FOUND;
END;
$$;
