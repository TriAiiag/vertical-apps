-- Create Farmers Table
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

-- Enable RLS
ALTER TABLE farmers ENABLE ROW LEVEL SECURITY;

-- Policies for Farmer Access

-- Anyone can read farmer listings (public storefront)
DROP POLICY IF EXISTS "Enable read for all" ON farmers;
CREATE POLICY "Enable read for all" ON farmers FOR SELECT USING (true);

-- CRITICAL FIX: Restrict INSERT to authenticated users whose phone matches their own profile.
-- Prevents anonymous or impersonation attacks from injecting rogue farmer records.
DROP POLICY IF EXISTS "Enable insert for verified self" ON farmers;
CREATE POLICY "Enable insert for verified self" ON farmers
    FOR INSERT TO authenticated
    WITH CHECK (phone = (SELECT phone FROM public.profiles WHERE id = auth.uid()));

-- UPDATE: same phone-match guard. Uses JWT app_metadata role for admin bypass
-- (avoids recursive profiles subquery inside the UPDATE check).
DROP POLICY IF EXISTS "Enable update for self" ON farmers;
CREATE POLICY "Enable update for self" ON farmers FOR UPDATE
    USING (
        phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        OR (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'agronomist')
    )
    WITH CHECK (
        phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        OR (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'agronomist')
    );

-- Add updated_at trigger logic (if needed, or just manual updates)
