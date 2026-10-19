-- Migration: products stock-flag coherence trigger
-- Round: W1 r180 (fix round; finding: r179 Shadow A Move 2, judge-verified)
--
-- DEFECT BEING CLOSED
--   The stock_available flag is maintained ONLY on the checkout decrement
--   path (20260825000001:310-311: stock_available = (qty - v) > 0). The two
--   RESTORE paths — cancel_order_and_restore_stock (20260826000000:138-142)
--   and expire_unpaid_orders (20260913000000:109-112) — increment
--   available_quantity WITHOUT flipping stock_available back. Reachable
--   sequence: checkout drains stock to 0 (flag → false) → customer cancels
--   (or the 30-min expiry sweep fires) → quantity > 0 again, flag stays
--   FALSE → the PDP renders a false "Sold Out" with purchase suppressed
--   while the grid still sells the item and checkout still honors the
--   quantity (route.ts isOutOfStock is quantity-based). PDP/grid/checkout
--   contradict each other on restocked inventory.
--
-- WHY A TRIGGER (not CREATE OR REPLACE of the two restore functions)
--   1. Re-emitting two 60+-line money-lane functions to change one SET
--      clause invites transcription drift; a 12-line trigger is auditable
--      at a glance.
--   2. The invariant is universal, not path-specific: ANY future writer
--      that changes available_quantity gets the flag co-maintained for
--      free. The two known offenders are patched by the same mechanism.
--   3. Repo precedent: engine-maintained derived state is the established
--      pattern here (search_vector is GENERATED ALWAYS STORED since
--      20261014030000; the pre-GENERATED trigger was dropped precisely
--      because a trigger cannot coexist with a GENERATED column).
--
-- SEMANTICS / BLAST RADIUS
--   - Fires ONLY when available_quantity is in the SET list of an UPDATE
--     (INSERTs untouched — the create route already coerces the flag).
--   - Writers that change ONLY stock_available (no quantity change) are
--     untouched — a deliberate "hide from sale without touching stock"
--     escape hatch stays available.
--   - The checkout decrement already writes the identical value the
--     trigger computes ((NEW.available_quantity > 0)) — verified no-op for
--     that path.
--   - Side effect (beneficial): the admin add-product form's numeric-into-
--     boolean writes become irrelevant whenever quantity is also written.
--
-- OWNER VERIFICATION (run after `supabase db push`; this migration is NOT
-- applied by the r180 code deploy — live DB apply is owner-side):
--   -- 1. trigger exists and fires:
--   SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.products'::regclass AND NOT tgisinternal;
--   -- 2. invariant holds end-to-end (expect 0 rows both ways):
--   SELECT id, available_quantity, stock_available FROM public.products
--     WHERE available_quantity > 0 AND stock_available = FALSE;
--   SELECT id, available_quantity, stock_available FROM public.products
--     WHERE available_quantity <= 0 AND stock_available = TRUE;
--   -- 3. live exercise: cancel a PENDING_HARVEST order that drained a SKU
--   --    to 0, then confirm the PDP no longer renders "Sold Out" for it.

CREATE OR REPLACE FUNCTION public.products_stock_flag_coherence()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- Co-maintain the sellable flag with the quantity it derives from.
    -- COALESCE guards a hypothetical NULL quantity (column is NOT NULL in
    -- practice). Plain comparison — no pg_catalog-qualified calls needed.
    NEW.stock_available := COALESCE(NEW.available_quantity, 0) > 0;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_products_stock_flag ON public.products;

CREATE TRIGGER trg_products_stock_flag
    BEFORE UPDATE OF available_quantity ON public.products
    FOR EACH ROW
    EXECUTE FUNCTION public.products_stock_flag_coherence();
