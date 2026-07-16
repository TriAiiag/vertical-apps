-- Jayeone OS: Role-Based Access Control (v23.0)

-- 1. Create Role Enum
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('farmer', 'admin', 'agronomist', 'customer', 'reviewer');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'reviewer';

-- 2. Create Profiles table linked to Supabase Auth
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role user_role NOT NULL DEFAULT 'customer',
    display_name TEXT,
    phone TEXT UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 3. Enable RLS on profiles
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Helper function to avoid N+1 RLS query performance issues
CREATE OR REPLACE FUNCTION public.get_user_role() 
RETURNS TEXT 
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role::text FROM public.profiles WHERE id = auth.uid();
$$;

-- 4. Profile Policies
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON profiles;
CREATE POLICY "Public profiles are viewable by everyone" ON profiles
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile" ON profiles
    FOR UPDATE USING (auth.uid() = id);

-- 5. Trigger for new user profile creation
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
    BEGIN
        INSERT INTO public.profiles (id, role, display_name, phone)
        VALUES (
            new.id, 
            'customer'::user_role, -- Hardcoded to customer, ignoring user-supplied metadata role
            new.raw_user_meta_data->>'display_name',
            new.phone
        );
    EXCEPTION
        WHEN unique_violation THEN
            -- Fallback: insert the profile without the duplicate phone number
            INSERT INTO public.profiles (id, role, display_name, phone)
            VALUES (new.id, 'customer'::user_role, new.raw_user_meta_data->>'display_name', NULL);
    END;
    RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 6. Trigger to prevent users from updating their own role
CREATE OR REPLACE FUNCTION public.preserve_profile_role()
RETURNS trigger AS $$
BEGIN
    -- Only restrict updates if they are performed by non-admins
    -- and the role is actually being changed.
    IF (NEW.role IS DISTINCT FROM OLD.role) AND (auth.uid() IS NOT NULL) AND (public.get_user_role() != 'admin' OR public.get_user_role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: Only admins can modify roles';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS ensure_profile_role_unchanged ON profiles;
CREATE TRIGGER ensure_profile_role_unchanged
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.preserve_profile_role();
