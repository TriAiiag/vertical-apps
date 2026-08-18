-- ReBAC policy allows farmers to read orders containing their products
CREATE POLICY "Farmer reads orders" ON orders
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.order_items
            JOIN public.products ON products.id = order_items.product_id
            WHERE order_items.order_id = orders.id
              AND products.farmer_id = auth.uid()
        )
    );

-- Storage bucket protected with RLS ownership policy
CREATE POLICY "Users access own uploads" ON storage.objects
    FOR ALL USING (
        auth.uid() = owner
    ) WITH CHECK (
        auth.uid() = owner
    );
