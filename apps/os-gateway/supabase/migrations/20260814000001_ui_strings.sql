-- Migration: ui_strings table for i18n
-- Purpose: Store Telugu shell strings and other i18n resources for the native app

CREATE TABLE IF NOT EXISTS public.ui_strings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key TEXT NOT NULL,
    lang TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(key, lang)
);

-- Enable RLS
ALTER TABLE public.ui_strings ENABLE ROW LEVEL SECURITY;

-- Allow public read access (so app can fetch translations without login if needed)
CREATE POLICY "ui_strings_select_policy" ON public.ui_strings
    FOR SELECT
    USING (true);

-- Insert initial Telugu shell strings
INSERT INTO public.ui_strings (key, lang, value) VALUES
('common.ok', 'te', 'సరే'),
('common.cancel', 'te', 'రద్దు చేయి'),
('common.loading', 'te', 'లోడ్ అవుతోంది...'),
('home.title', 'te', 'జయన్ ఓఎస్'),
('settings.language', 'te', 'భాష')
ON CONFLICT (key, lang) DO UPDATE SET value = EXCLUDED.value;

-- Insert English fallback strings
INSERT INTO public.ui_strings (key, lang, value) VALUES
('common.ok',          'en', 'OK'),
('common.cancel',      'en', 'Cancel'),
('common.loading',     'en', 'Loading...'),
('home.title',         'en', 'Jayeone OS'),
('settings.language',  'en', 'Language')
ON CONFLICT (key, lang) DO UPDATE SET value = EXCLUDED.value;
