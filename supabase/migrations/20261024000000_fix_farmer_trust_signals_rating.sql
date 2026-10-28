-- 20261024000000_fix_farmer_trust_signals_rating.sql
-- Forward-only idempotent migration fixing fabricated rating for new farmers.
-- Ground truth: When a farmer has zero reviews, avg_rating must be NULL.
-- Adds review_count explicitly so UI can distinguish zero reviews from unrated.

CREATE OR REPLACE FUNCTION public.get_farmer_trust_signals(p_farmer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_total_orders INT;
    v_avg_rating NUMERIC;
    v_review_count INT;
    v_active_plots INT;
BEGIN
    SELECT COUNT(*) INTO v_total_orders FROM public.orders WHERE farmer_id = p_farmer_id;
    SELECT AVG(rating), COUNT(*) INTO v_avg_rating, v_review_count FROM public.reviews WHERE farmer_id = p_farmer_id;
    SELECT COUNT(*) INTO v_active_plots FROM public.farm_plots WHERE farmer_id = p_farmer_id;

    RETURN jsonb_build_object(
        'farmer_id', p_farmer_id,
        'total_orders', COALESCE(v_total_orders, 0),
        'avg_rating', v_avg_rating,
        'review_count', COALESCE(v_review_count, 0),
        'active_plots', COALESCE(v_active_plots, 0)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_farmer_trust_signals(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_farmer_trust_signals(UUID) TO authenticated, anon, service_role;
