-- RECOVERED: applied SQL for remote-ledger entry 20260521120504 (ledger name: 58_0_farm_videos)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- 58.0_farm_videos.sql
-- Live Discovery Feed Video Registry and Storage Buckets

-- 1. Create farm_videos table
CREATE TABLE IF NOT EXISTS public.farm_videos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
    video_url TEXT NOT NULL,
    thumbnail_url TEXT,
    view_count INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_farm_videos_farmer ON public.farm_videos(farmer_id);

-- 2. Create Storage Bucket for farm videos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'farm_videos',
    'farm_videos',
    true,
    52428800, -- 50MB limit
    ARRAY['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska']
)
ON CONFLICT (id) DO NOTHING;

-- 3. Enable RLS
ALTER TABLE public.farm_videos ENABLE ROW LEVEL SECURITY;

-- 4. Policies for farm_videos
CREATE POLICY "Allow public read access to farm_videos" ON public.farm_videos
    FOR SELECT USING (true);

CREATE POLICY "Allow farmers to upload their own videos" ON public.farm_videos
    FOR INSERT TO authenticated WITH CHECK (true);

-- 5. Storage Policies for farm_videos bucket
CREATE POLICY "Allow public read access to farm_videos objects"
    ON storage.objects FOR SELECT USING (bucket_id = 'farm_videos');

CREATE POLICY "Allow authenticated users to upload farm_videos objects"
    ON storage.objects FOR INSERT TO authenticated WITH CHECK (
        bucket_id = 'farm_videos'
    );

-- 6. Atomic Increment Function
CREATE OR REPLACE FUNCTION public.increment_video_view(p_video_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.farm_videos
    SET view_count = view_count + 1
    WHERE id = p_video_id;
END;
$$;
