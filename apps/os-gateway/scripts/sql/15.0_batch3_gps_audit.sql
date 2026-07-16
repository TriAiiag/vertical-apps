-- 0. Ensure Farmers Table exists (from 8.1_create_farmers.sql)
CREATE TABLE IF NOT EXISTS farmers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  language TEXT DEFAULT 'en',
  lat NUMERIC(10, 7),
  lng NUMERIC(10, 7),
  plot_boundary JSONB, -- Array of {lat, lng}
  crops JSONB DEFAULT '[]', -- Array of crop names
  experience TEXT,
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS (if not already enabled)
ALTER TABLE farmers ENABLE ROW LEVEL SECURITY;

-- 1. GPS columns on disease_detections
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS lat DECIMAL(9,6);
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS lng DECIMAL(9,6);
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS image_urls TEXT[];
ALTER TABLE disease_detections ADD COLUMN IF NOT EXISTS video_url TEXT;

-- 2. Complete audit trail on arbiter_decisions
ALTER TABLE arbiter_decisions ADD COLUMN IF NOT EXISTS vision_model_used TEXT;
ALTER TABLE arbiter_decisions ADD COLUMN IF NOT EXISTS raw_vision_output JSONB;
ALTER TABLE arbiter_decisions ADD COLUMN IF NOT EXISTS safety_override_fired BOOLEAN DEFAULT FALSE;

-- 3. Planting dates on farmers
ALTER TABLE farmers ADD COLUMN IF NOT EXISTS planting_dates JSONB;
