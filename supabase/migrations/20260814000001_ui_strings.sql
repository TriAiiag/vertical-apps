-- 20260814000001_ui_strings.sql
CREATE TABLE IF NOT EXISTS public.ui_strings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    string_key TEXT UNIQUE NOT NULL,
    category TEXT NOT NULL DEFAULT 'common',
    en TEXT NOT NULL,
    te TEXT NOT NULL,
    hi TEXT,
    ta TEXT,
    kn TEXT,
    context_notes TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ui_strings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read ui_strings" ON public.ui_strings;
CREATE POLICY "Public read ui_strings" ON public.ui_strings FOR SELECT USING (true);
