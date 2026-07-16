CREATE TABLE IF NOT EXISTS farm_plots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
    nickname TEXT NOT NULL,
    gps_status TEXT DEFAULT 'pending' CHECK (gps_status IN ('pending', 'pin_only', 'traced')),
    area_acres NUMERIC(8, 2),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE farm_plots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read for self farm plots" ON farm_plots
    FOR SELECT TO authenticated
    USING (
        farmer_id IN (
            SELECT id FROM farmers WHERE phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        )
        OR (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'agronomist')
    );
