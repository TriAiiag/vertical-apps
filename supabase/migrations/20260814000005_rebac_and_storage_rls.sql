-- ReBAC and Storage Objects RLS Policies
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES public.farmers(id);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmer reads orders" ON orders;
CREATE POLICY "Farmer reads orders" ON orders
FOR SELECT USING (
    auth.uid() = farmer_id OR
    auth.uid() IN (
        SELECT farmer_id FROM public.family_members WHERE phone_number = auth.jwt()->>'phone'
    )
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        BEGIN
            EXECUTE 'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
        BEGIN
            EXECUTE 'DROP POLICY IF EXISTS "Users access own uploads" ON storage.objects;';
            EXECUTE 'CREATE POLICY "Users access own uploads" ON storage.objects FOR ALL USING (bucket_id = ''public-uploads'' OR auth.uid()::text = (storage.foldername(name))[1]);';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END IF;
END $$;
