-- RECOVERED: applied SQL for remote-ledger entry 20260529061521 (ledger name: 011_release_inventory_rpc_v2)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
DROP FUNCTION IF EXISTS public.release_inventory(UUID, INTEGER);

CREATE OR REPLACE FUNCTION public.release_inventory(
    p_product_id UUID,
    p_quantity INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RETURN FALSE;
    END IF;

    UPDATE public.products
    SET available_quantity = COALESCE(available_quantity, 0) + p_quantity
    WHERE id = p_product_id;

    RETURN FOUND;
END;
$$;
