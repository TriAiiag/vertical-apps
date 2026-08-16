-- S3-C: Storage RLS Migration
-- Ensure that storage.objects has basic RLS policies so that files are not publicly accessible by default unless specified.

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- Allow public read access to certain buckets (like product_images if needed)
CREATE POLICY "Public Read Access"
ON storage.objects FOR SELECT
USING (bucket_id IN ('product_images', 'avatars', 'public_assets'));

-- Allow authenticated users to upload files to their own paths
CREATE POLICY "Authenticated users can upload"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id IN ('farmer_scans', 'product_images', 'media', 'avatars') AND auth.uid() = owner);

-- Allow authenticated users to update/delete their own files
CREATE POLICY "Users can update own files"
ON storage.objects FOR UPDATE
TO authenticated
USING (auth.uid() = owner);

CREATE POLICY "Users can delete own files"
ON storage.objects FOR DELETE
TO authenticated
USING (auth.uid() = owner);
