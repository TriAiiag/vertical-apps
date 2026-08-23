-- Family members table for multiple operators on single farm profile
CREATE TABLE IF NOT EXISTS public.family_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone_number TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'helper' CHECK (role IN ('primary', 'co_owner', 'helper', 'viewer')),
    can_harvest BOOLEAN DEFAULT false,
    can_manage_prices BOOLEAN DEFAULT false,
    can_withdraw BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmers manage own family members" ON public.family_members;
CREATE POLICY "Farmers manage own family members"
ON public.family_members FOR ALL
USING (auth.uid() = farmer_id);
