import os
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

# 1. Update 20260814000003_trust_signals_rpc.sql
f3 = mig_dir / "20260814000003_trust_signals_rpc.sql"
content3 = """-- 20260814000003_trust_signals_rpc.sql

CREATE TABLE IF NOT EXISTS public.reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    rating NUMERIC(2,1) NOT NULL CHECK (rating >= 1.0 AND rating <= 5.0),
    comment TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can read reviews" ON public.reviews;
CREATE POLICY "Anyone can read reviews" ON public.reviews FOR SELECT USING (true);

CREATE TABLE IF NOT EXISTS public.farm_plots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
    plot_name TEXT NOT NULL,
    crop_type TEXT,
    acreage NUMERIC(6,2),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.farm_plots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable read for self farm plots" ON public.farm_plots;
CREATE POLICY "Enable read for self farm plots" ON public.farm_plots FOR ALL USING (auth.uid() = farmer_id);

CREATE OR REPLACE FUNCTION public.get_farmer_trust_signals(p_farmer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_total_orders INT;
    v_avg_rating NUMERIC;
    v_active_plots INT;
BEGIN
    SELECT COUNT(*) INTO v_total_orders FROM public.orders WHERE farmer_id = p_farmer_id;
    SELECT COALESCE(AVG(rating), 5.0) INTO v_avg_rating FROM public.reviews WHERE farmer_id = p_farmer_id;
    SELECT COUNT(*) INTO v_active_plots FROM public.farm_plots WHERE farmer_id = p_farmer_id;

    RETURN jsonb_build_object(
        'farmer_id', p_farmer_id,
        'total_orders', COALESCE(v_total_orders, 0),
        'avg_rating', COALESCE(v_avg_rating, 5.0),
        'active_plots', COALESCE(v_active_plots, 0)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_farmer_trust_signals(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_farmer_trust_signals(UUID) TO authenticated, anon, service_role;
"""
f3.write_text(content3, encoding="utf-8")

# 2. Update 20260814000004_add_indexes.sql
f4 = mig_dir / "20260814000004_add_indexes.sql"
content4 = """-- 20260814000004_add_indexes.sql
CREATE INDEX IF NOT EXISTS idx_orders_customer_created_at ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_created_at ON public.reviews(customer_id, created_at DESC);
"""
f4.write_text(content4, encoding="utf-8")

# 3. Sync to apps/os-gateway/supabase/migrations
for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("Synchronized trust signals, reviews, and add_indexes migrations!")
