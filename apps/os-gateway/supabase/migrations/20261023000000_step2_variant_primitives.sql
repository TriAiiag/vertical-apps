-- ==============================================================================
-- JAYEON OS — FORWARD-FIXING MIGRATION: STEP 2 VARIANT PRIMITIVES (PHASE 1)
-- Migration: 20261023000000_step2_variant_primitives.sql
-- Directives: Issue #103, Step 2 / Z r196 & r200 Binding Adjudications
--
-- INVARIANTS & DIRECTIVES:
--   1. Zero-FLOAT financial integrity: price_paise is INTEGER > 0.
--   2. Direct copy of price_per_unit (already integer paise in products, S-V1);
--      zero multiplication by 100, zero fabricated fallback prices.
--   3. Phase 1 is strictly ADDITIVE-ONLY (S-V2): NO sync trigger in Phase 1 to
--      prevent stock-resurrection loops with live checkout. Trigger + atomic
--      checkout rewrite land together in Phase 3.
--   4. C-V4 enforcement (S-V3): order_items gets chk_variant_line_integer_qty.
--   5. FK indexing (S-V4): .agents/AGENTS.md L72 mandate enforced.
--   6. Unit-neutral SKU suffix '-D1' (S-V5).
--   7. Available quantity aligned to NUMERIC(10,2) (S-V8).
--   8. Role-named RLS policies: TO anon, authenticated, service_role.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- PART 1: Table Creation — product_variants
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_variants (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id          UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    sku                 TEXT,
    title               TEXT NOT NULL,
    unit                TEXT NOT NULL DEFAULT 'kg',
    quantity            NUMERIC(10,2) NOT NULL DEFAULT 1.0,
    price_paise         INTEGER NOT NULL CHECK (price_paise > 0),
    team_price_paise    INTEGER CHECK (team_price_paise IS NULL OR team_price_paise > 0),
    available_quantity  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
    is_default          BOOLEAN NOT NULL DEFAULT false,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_pv_pack_quantity_positive 
        CHECK (quantity > 0)
);

-- ------------------------------------------------------------------------------
-- PART 2: Indexing (.agents/AGENTS.md L72 Mandate)
-- ------------------------------------------------------------------------------
-- Mandatory FK index
CREATE INDEX IF NOT EXISTS idx_product_variants_product_id 
    ON public.product_variants(product_id);

-- At most one default variant per product
CREATE UNIQUE INDEX IF NOT EXISTS uq_product_variants_one_default 
    ON public.product_variants(product_id) 
    WHERE is_default = true;

-- SKU uniqueness per product
CREATE UNIQUE INDEX IF NOT EXISTS uq_product_variants_product_sku 
    ON public.product_variants(product_id, sku) 
    WHERE sku IS NOT NULL;

-- Active variant filtering index
CREATE INDEX IF NOT EXISTS idx_product_variants_active 
    ON public.product_variants(product_id, is_active) 
    WHERE is_active = true;

-- ------------------------------------------------------------------------------
-- PART 3: Schema Integration — order_items
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' 
          AND table_name = 'order_items' 
          AND column_name = 'variant_id'
    ) THEN
        ALTER TABLE public.order_items 
            ADD COLUMN variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' 
          AND table_name = 'order_items' 
          AND column_name = 'variant_title'
    ) THEN
        ALTER TABLE public.order_items 
            ADD COLUMN variant_title TEXT;
    END IF;
END $$;

-- Mandatory FK index on order_items(variant_id) (.agents/AGENTS.md L72)
CREATE INDEX IF NOT EXISTS idx_order_items_variant_id 
    ON public.order_items(variant_id);

-- S-V3 (C-V4): Integer quantity constraint on variant order lines
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_variant_line_integer_qty'
    ) THEN
        ALTER TABLE public.order_items
            ADD CONSTRAINT chk_variant_line_integer_qty
            CHECK (variant_id IS NULL OR (quantity > 0 AND quantity = FLOOR(quantity)));
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- PART 4: Row Level Security (RLS) on product_variants
-- ------------------------------------------------------------------------------
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_active_variants" ON public.product_variants;
CREATE POLICY "public_read_active_variants" 
    ON public.product_variants 
    FOR SELECT 
    TO anon, authenticated 
    USING (is_active = true);

DROP POLICY IF EXISTS "service_role_all_variants" ON public.product_variants;
CREATE POLICY "service_role_all_variants" 
    ON public.product_variants 
    FOR ALL 
    TO service_role 
    USING (true) 
    WITH CHECK (true);

DROP POLICY IF EXISTS "farmers_manage_own_variants" ON public.product_variants;
CREATE POLICY "farmers_manage_own_variants" 
    ON public.product_variants 
    FOR ALL 
    TO authenticated 
    USING (
        EXISTS (
            SELECT 1 FROM public.products p
            JOIN public.farmers f ON f.id = p.farmer_id
            WHERE p.id = product_variants.product_id 
              AND f.user_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.products p
            JOIN public.farmers f ON f.id = p.farmer_id
            WHERE p.id = product_variants.product_id 
              AND f.user_id = auth.uid()
        )
    );

-- ------------------------------------------------------------------------------
-- PART 5: Idempotent Default Variant Backfill (S-V1 & S-V5)
-- ------------------------------------------------------------------------------
-- S-V1: Direct copy of price_per_unit (already integer paise in products schema).
-- Zero multiplication by 100, zero invented/fabricated fallback prices.
-- S-V5: Unit-neutral SKU suffix '-D1' (Default variant 1).
INSERT INTO public.product_variants (
    product_id,
    sku,
    title,
    unit,
    quantity,
    price_paise,
    team_price_paise,
    available_quantity,
    is_default,
    is_active,
    created_at,
    updated_at
)
SELECT
    p.id AS product_id,
    'SKU-' || SUBSTRING(REPLACE(p.id::text, '-', ''), 1, 8) || '-D1' AS sku,
    COALESCE(NULLIF(TRIM(p.unit), ''), '1 unit') AS title,
    COALESCE(NULLIF(TRIM(p.unit), ''), 'kg') AS unit,
    1.00 AS quantity,
    p.price_per_unit AS price_paise,
    p.team_price AS team_price_paise,
    COALESCE(p.available_quantity, 0) AS available_quantity,
    true AS is_default,
    COALESCE(p.is_active, true) AS is_active,
    COALESCE(p.created_at, NOW()) AS created_at,
    NOW() AS updated_at
FROM public.products p
WHERE NOT EXISTS (
    SELECT 1 FROM public.product_variants pv
    WHERE pv.product_id = p.id AND pv.is_default = true
);
