-- RECOVERED: applied SQL for remote-ledger entry 20260521120452 (ledger name: 57_0_product_reviews)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- 57.0_product_reviews.sql
-- Customer Review System with AI moderation and storage buckets.

-- 1. Create product_reviews table
CREATE TABLE IF NOT EXISTS public.product_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
    rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    review_text TEXT,
    images TEXT[] DEFAULT '{}'::TEXT[],
    farmer_response TEXT,
    ai_moderation_status VARCHAR(50) DEFAULT 'PENDING' CHECK (ai_moderation_status IN ('PENDING', 'APPROVED', 'REDACTED', 'BLOCKED')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_product_reviews_product ON public.product_reviews(product_id);
CREATE INDEX IF NOT EXISTS idx_product_reviews_customer ON public.product_reviews(customer_id);

-- 2. Create Storage Bucket for review images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'review_images',
    'review_images',
    true,
    5242880, -- 5MB limit
    ARRAY['image/jpeg', 'image/png', 'image/jpg']
)
ON CONFLICT (id) DO NOTHING;

-- 3. Enable RLS
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;

-- 4. Policies for product_reviews
CREATE POLICY "Allow public read access to approved reviews" ON public.product_reviews
    FOR SELECT USING (ai_moderation_status IN ('APPROVED', 'REDACTED'));

CREATE POLICY "Allow authenticated users to insert reviews" ON public.product_reviews
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Allow farmers to reply to reviews" ON public.product_reviews
    FOR UPDATE TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.products p
            WHERE p.id = product_id AND p.farmer_id = (
                SELECT id FROM public.farmers WHERE id = p.farmer_id
            )
        )
    );

-- 5. Storage Policies for review_images bucket
CREATE POLICY "Allow public read access to review_images"
    ON storage.objects FOR SELECT USING (bucket_id = 'review_images');

CREATE POLICY "Allow authenticated users to upload review_images"
    ON storage.objects FOR INSERT TO authenticated WITH CHECK (
        bucket_id = 'review_images'
    );
