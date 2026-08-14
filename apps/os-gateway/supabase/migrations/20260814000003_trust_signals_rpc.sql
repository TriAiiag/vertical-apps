-- Migration: RPC for trust signals
-- Purpose: Provide pure SQL analytical queries for collusion and review velocity

CREATE OR REPLACE FUNCTION public.get_collusion_signals(
    min_order_count INT DEFAULT 5,
    max_days INT DEFAULT 30
)
RETURNS TABLE (
    farmer_id UUID,
    customer_id UUID,
    order_count BIGINT,
    total_value NUMERIC(12,2)
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        o.farmer_id,
        o.customer_id,
        COUNT(o.id) as order_count,
        SUM(o.total_amount) as total_value
    FROM public.orders o
    WHERE o.created_at >= NOW() - (max_days || ' days')::INTERVAL
    AND o.status = 'COMPLETED'
    GROUP BY o.farmer_id, o.customer_id
    HAVING COUNT(o.id) >= min_order_count
    ORDER BY order_count DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_review_velocity(
    hours_window INT DEFAULT 24,
    min_reviews INT DEFAULT 3
)
RETURNS TABLE (
    customer_id UUID,
    review_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        r.customer_id,
        COUNT(r.id) as review_count
    FROM public.reviews r
    WHERE r.created_at >= NOW() - (hours_window || ' hours')::INTERVAL
    GROUP BY r.customer_id
    HAVING COUNT(r.id) >= min_reviews
    ORDER BY review_count DESC;
END;
$$;
