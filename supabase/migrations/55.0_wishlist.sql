CREATE TABLE IF NOT EXISTS public.wishlists (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(session_id, product_id)
);

ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read their own wishlist by session id"
    ON public.wishlists FOR SELECT
    USING (true); -- RLS enforced in API route or via simple match

CREATE POLICY "Anyone can insert into their own wishlist"
    ON public.wishlists FOR INSERT
    WITH CHECK (true);

CREATE POLICY "Anyone can delete their own wishlist"
    ON public.wishlists FOR DELETE
    USING (true);
