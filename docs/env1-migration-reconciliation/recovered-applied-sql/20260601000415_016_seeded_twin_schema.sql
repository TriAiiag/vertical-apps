-- RECOVERED: applied SQL for remote-ledger entry 20260601000415 (ledger name: 016_seeded_twin_schema)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- ============================================================
-- Migration 016: Multi-Region Seeded Twin Schema & Data
-- JayeoneOS Phase 8: Living Digital Twin
-- ============================================================

-- 1. Create farmer_profiles table
CREATE TABLE IF NOT EXISTS public.farmer_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    language TEXT NOT NULL DEFAULT 'en',
    region TEXT NOT NULL CHECK (region IN ('Andhra Pradesh', 'Maharashtra', 'Punjab')),
    auto_list_products BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT timezone('utc', now())
);

-- 2. Create sovereign_plots table
CREATE TABLE IF NOT EXISTS public.sovereign_plots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES public.farmer_profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    crop_name TEXT NOT NULL,
    health_index NUMERIC(5,2) DEFAULT 100.00,
    soil_moisture NUMERIC(5,2) DEFAULT 50.00,
    pest_level NUMERIC(5,2) DEFAULT 0.00,
    temperature NUMERIC(5,2) DEFAULT 25.00,
    humidity NUMERIC(5,2) DEFAULT 60.00,
    lat NUMERIC(9,6) NOT NULL,
    lng NUMERIC(9,6) NOT NULL,
    status TEXT DEFAULT 'Optimal' CHECK (status IN ('Optimal', 'Threatened', 'Recovering')),
    last_scouted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT timezone('utc', now())
);

-- 3. Create historical_weather table
CREATE TABLE IF NOT EXISTS public.historical_weather (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region TEXT NOT NULL CHECK (region IN ('Andhra Pradesh', 'Maharashtra', 'Punjab')),
    day_of_year INT NOT NULL CHECK (day_of_year BETWEEN 1 AND 366),
    temp NUMERIC(5,2) NOT NULL,
    humidity NUMERIC(5,2) NOT NULL,
    rain NUMERIC(5,2) DEFAULT 0.00,
    pest_multiplier NUMERIC(3,2) DEFAULT 1.00,
    UNIQUE (region, day_of_year)
);

-- 4. Create simulation_state table
CREATE TABLE IF NOT EXISTS public.simulation_state (
    id INT PRIMARY KEY DEFAULT 1,
    day_of_year INT NOT NULL DEFAULT 1,
    is_black_swan BOOLEAN DEFAULT false,
    resilience NUMERIC(5,2) DEFAULT 100.00,
    customer_satisfaction NUMERIC(5,2) DEFAULT 90.00
);

-- 5. Enable RLS
ALTER TABLE public.farmer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sovereign_plots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historical_weather ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_state ENABLE ROW LEVEL SECURITY;

-- 6. Define RLS Policies
-- farmer_profiles Policies
DROP POLICY IF EXISTS "farmer_profiles_public_read" ON public.farmer_profiles;
CREATE POLICY "farmer_profiles_public_read" ON public.farmer_profiles
    FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "farmer_profiles_admin_all" ON public.farmer_profiles;
CREATE POLICY "farmer_profiles_admin_all" ON public.farmer_profiles
    FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'::user_role))
    WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'::user_role));

-- sovereign_plots Policies
DROP POLICY IF EXISTS "sovereign_plots_public_read" ON public.sovereign_plots;
CREATE POLICY "sovereign_plots_public_read" ON public.sovereign_plots
    FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "sovereign_plots_admin_all" ON public.sovereign_plots;
CREATE POLICY "sovereign_plots_admin_all" ON public.sovereign_plots
    FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'::user_role))
    WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'::user_role));

-- historical_weather Policies
DROP POLICY IF EXISTS "historical_weather_public_read" ON public.historical_weather;
CREATE POLICY "historical_weather_public_read" ON public.historical_weather
    FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "historical_weather_admin_all" ON public.historical_weather;
CREATE POLICY "historical_weather_admin_all" ON public.historical_weather
    FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'::user_role))
    WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'::user_role));

-- simulation_state Policies
DROP POLICY IF EXISTS "simulation_state_public_read" ON public.simulation_state;
CREATE POLICY "simulation_state_public_read" ON public.simulation_state
    FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "simulation_state_admin_all" ON public.simulation_state;
CREATE POLICY "simulation_state_admin_all" ON public.simulation_state
    FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'::user_role))
    WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'::user_role));

-- 7. Seed Farmer Profiles & Sovereign Plots (30 Total: 10 AP, 10 MH, 10 PB)
DO $$
DECLARE
    f_id UUID;
BEGIN
    -- ────────────────────────────────────────────────────────
    -- ANDHRA PRADESH (Language: te | region: Andhra Pradesh)
    -- ────────────────────────────────────────────────────────
    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000001', 'Venkat Rao', '+919000000001', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000001', 'Narpala North Plot', 'Groundnut', 14.7176, 77.8181, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000002', 'Srinivas Reddy', '+919000000002', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000002', 'Reddy Chilli Field', 'Chilli', 14.7201, 77.8220, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000003', 'Ramana Naidu', '+919000000003', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000003', 'Ramana Groundnut Flat', 'Groundnut', 14.7150, 77.8105, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000004', 'Prasad Babu', '+919000000004', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000004', 'Babu Agri Haven', 'Chilli', 14.7255, 77.8310, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000005', 'Lakshmi Devi', '+919000000005', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000005', 'Lakshmi Organic Groundnut', 'Groundnut', 14.7112, 77.8090, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000006', 'Koteswara Rao', '+919000000006', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000006', 'Koteswara Chilli Zone', 'Chilli', 14.7310, 77.8420, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000007', 'Anjaneyulu', '+919000000007', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000007', 'Anji Groundnut Plot', 'Groundnut', 14.7088, 77.8150, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000008', 'Adinarayana', '+919000000008', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000008', 'Adi Chilli Field', 'Chilli', 14.7215, 77.8160, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000009', 'Chenna Kesava', '+919000000009', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000009', 'Kesava Groundnut Hill', 'Groundnut', 14.7330, 77.8510, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000010', 'Satyanarayana', '+919000000010', 'te', 'Andhra Pradesh', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000010', 'Satya Organic Farms', 'Chilli', 14.7180, 77.0015, 'Optimal') ON CONFLICT DO NOTHING;


    -- ────────────────────────────────────────────────────────
    -- MAHARASHTRA (Language: mr | region: Maharashtra)
    -- ────────────────────────────────────────────────────────
    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000011', 'Shivaji Patil', '+919100000001', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000011', 'Patil Sugarcane Estate', 'Sugarcane', 18.5204, 73.8567, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000012', 'Sanjay Deshmukh', '+919100000002', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000012', 'Deshmukh Onion Fields', 'Onion', 18.5250, 73.8610, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000013', 'Ramesh Kadam', '+919100000003', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000013', 'Ramesh Sugarcane Plot', 'Sugarcane', 18.5150, 73.8450, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000014', 'Anand Shinde', '+919100000004', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000014', 'Shinde Onion Hub', 'Onion', 18.5380, 73.8750, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000015', 'Babasaheb Gawade', '+919100000005', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000015', 'Gawade Sugarcane Land', 'Sugarcane', 18.5110, 73.8390, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000016', 'Tukaram More', '+919100000006', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000016', 'More Onion Farm', 'Onion', 18.5410, 73.8820, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000017', 'Eknath Shinde', '+919100000007', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000017', 'Sovereign Sugarcane Shinde', 'Sugarcane', 18.5080, 73.8510, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000018', 'Vilasrao Chavan', '+919100000008', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000018', 'Chavan Onion Field', 'Onion', 18.5220, 73.8590, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000019', 'Devendra Fadnavis', '+919100000009', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000019', 'Fadnavis Cane Sanctuary', 'Sugarcane', 18.5350, 73.8910, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000020', 'Sharad Pawar', '+919100000010', 'mr', 'Maharashtra', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000020', 'Pawar Agro Co-op Onion', 'Onion', 18.5180, 73.8350, 'Optimal') ON CONFLICT DO NOTHING;


    -- ────────────────────────────────────────────────────────
    -- PUNJAB (Language: pa | region: Punjab)
    -- ────────────────────────────────────────────────────────
    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000021', 'Gurpreet Singh', '+919200000001', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000021', 'Gurpreet Wheat Farm', 'Wheat', 30.9010, 75.8573, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000022', 'Harpreet Kaur', '+919200000002', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000022', 'Harpreet Cotton Field', 'Cotton', 30.9050, 75.8610, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000023', 'Jaspreet Singh', '+919200000003', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000023', 'Jaspreet Wheat Belt', 'Wheat', 30.8950, 75.8450, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000024', 'Balwinder Singh', '+919200000004', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000024', 'Balwinder Golden Cotton', 'Cotton', 30.9180, 75.8750, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000025', 'Sukhwinder Singh', '+919200000005', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000025', 'Sukhwinder Premium Wheat', 'Wheat', 30.8910, 75.8390, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000026', 'Manpreet Kaur', '+919200000006', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000026', 'Manpreet Organic Cotton', 'Cotton', 30.9210, 75.8820, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000027', 'Jagdish Singh', '+919200000007', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000027', 'Jagdish Wheat Flat', 'Wheat', 30.8880, 75.8510, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000028', 'Ranjit Singh', '+919200000008', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000028', 'Ranjit Cotton Zone', 'Cotton', 30.9020, 75.8590, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000029', 'Amritpal Singh', '+919200000009', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000029', 'Amritpal Wheat Hub', 'Wheat', 30.9150, 75.8910, 'Optimal') ON CONFLICT DO NOTHING;

    INSERT INTO public.farmer_profiles (id, name, phone, language, region, auto_list_products)
    VALUES ('a0eebc99-ac00-4111-8111-000000000030', 'Hardeep Singh', '+919200000010', 'pa', 'Punjab', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.sovereign_plots (farmer_id, name, crop_name, lat, lng, status)
    VALUES ('a0eebc99-ac00-4111-8111-000000000030', 'Hardeep Cotton Fields', 'Cotton', 30.8980, 75.8350, 'Optimal') ON CONFLICT DO NOTHING;

    -- Seed the initial simulation state row
    INSERT INTO public.simulation_state (id, day_of_year, is_black_swan, resilience, customer_satisfaction)
    VALUES (1, 1, false, 100.00, 90.00)
    ON CONFLICT (id) DO NOTHING;
END $$;

-- 8. Seed Weather logs dynamically (365 days * 3 regions = 1095 rows)
DO $$
DECLARE
    d INT;
    temp NUMERIC;
    hum NUMERIC;
    rain NUMERIC;
    pest NUMERIC;
BEGIN
    -- Andhra Pradesh
    FOR d IN 1..365 LOOP
        -- Seasonality logic
        IF d BETWEEN 90 AND 180 THEN -- Summer (Very Hot/Dry)
            temp := 35 + random() * 7;
            hum := 30 + random() * 15;
            rain := 0.0;
            pest := 1.0 + random() * 0.3;
        ELSIF d BETWEEN 181 AND 270 THEN -- Monsoon (Warm/Wet)
            temp := 28 + random() * 5;
            hum := 70 + random() * 15;
            rain := random() * 15;
            pest := 1.2 + random() * 0.5;
        ELSE -- Winter/Mild (Mild/Dry)
            temp := 22 + random() * 6;
            hum := 45 + random() * 15;
            rain := 0.0;
            pest := 0.8 + random() * 0.2;
        END IF;
        INSERT INTO public.historical_weather (region, day_of_year, temp, humidity, rain, pest_multiplier)
        VALUES ('Andhra Pradesh', d, temp, hum, rain, pest)
        ON CONFLICT (region, day_of_year) 
        DO UPDATE SET temp = EXCLUDED.temp, humidity = EXCLUDED.humidity, rain = EXCLUDED.rain, pest_multiplier = EXCLUDED.pest_multiplier;
    END LOOP;

    -- Maharashtra
    FOR d IN 1..365 LOOP
        -- Seasonality logic
        IF d BETWEEN 80 AND 160 THEN -- Summer
            temp := 32 + random() * 6;
            hum := 40 + random() * 15;
            rain := 0.0;
            pest := 1.0 + random() * 0.2;
        ELSIF d BETWEEN 161 AND 260 THEN -- Monsoon (Heavy Wet)
            temp := 26 + random() * 4;
            hum := 80 + random() * 15;
            rain := random() * 30;
            pest := 1.3 + random() * 0.6;
        ELSE -- Mild Winter
            temp := 20 + random() * 6;
            hum := 50 + random() * 15;
            rain := 0.0;
            pest := 0.8 + random() * 0.2;
        END IF;
        INSERT INTO public.historical_weather (region, day_of_year, temp, humidity, rain, pest_multiplier)
        VALUES ('Maharashtra', d, temp, hum, rain, pest)
        ON CONFLICT (region, day_of_year)
        DO UPDATE SET temp = EXCLUDED.temp, humidity = EXCLUDED.humidity, rain = EXCLUDED.rain, pest_multiplier = EXCLUDED.pest_multiplier;
    END LOOP;

    -- Punjab
    FOR d IN 1..365 LOOP
        -- Seasonality logic
        IF d BETWEEN 100 AND 180 THEN -- Extreme Summer (Scorching)
            temp := 37 + random() * 8;
            hum := 25 + random() * 15;
            rain := 0.0;
            pest := 1.1 + random() * 0.3;
        ELSIF d BETWEEN 181 AND 260 THEN -- Monsoon
            temp := 28 + random() * 5;
            hum := 70 + random() * 15;
            rain := random() * 10;
            pest := 1.2 + random() * 0.4;
        ELSE -- Winter (Extreme Cold)
            IF d BETWEEN 340 AND 365 OR d BETWEEN 1 AND 45 THEN
                temp := 6 + random() * 8; -- Cold (6-14C)
                hum := 80 + random() * 10;
                rain := random() * 2;
                pest := 0.5 + random() * 0.2;
            ELSE -- Transition Mild
                temp := 18 + random() * 8;
                hum := 45 + random() * 15;
                rain := 0.0;
                pest := 0.8 + random() * 0.2;
            END IF;
        END IF;
        INSERT INTO public.historical_weather (region, day_of_year, temp, humidity, rain, pest_multiplier)
        VALUES ('Punjab', d, temp, hum, rain, pest)
        ON CONFLICT (region, day_of_year)
        DO UPDATE SET temp = EXCLUDED.temp, humidity = EXCLUDED.humidity, rain = EXCLUDED.rain, pest_multiplier = EXCLUDED.pest_multiplier;
    END LOOP;
END $$;

-- 9. Seed agronomist knowledge chunks (for Chilli, Groundnut, Sugarcane, Onion, Wheat, and Cotton)
INSERT INTO public.knowledge_chunks (source, crop_name, content, language) VALUES
('Bayer Crop Science Manual', 'Groundnut', 'Aphids on Groundnut: Mist with a mild Soap-Oil emulsion or cold Amritdhara spray. For strategic defense, plant Marigold as a perimeter trap crop and introduce ladybug predators to control colonies.', 'en'),
('AP Agronomy Guidelines', 'Chilli', 'Thrips and Leaf Curl in Chilli: Apply neem oil spray (5ml per Litre of water) or a garlic-chilli extract. Ensure proper drainage to avoid root rot and maintain plant spacing for air circulation.', 'en'),
('Maharashtra Sugarcane Board', 'Sugarcane', 'Red Rot in Sugarcane: Treat seed sets with Trichoderma viride before planting. Rotate sugarcane fields with legume crops like soybean or black gram to break the pathogen cycle.', 'en'),
('Pune Agricultural Extension', 'Onion', 'Purple Blotch in Onion: Prevent moisture accumulation on leaves. Apply a foliar spray of sour buttermilk (5L in 100L water) mixed with turmeric powder to control fungal spore growth.', 'en'),
('Punjab Agricultural University', 'Wheat', 'Leaf Rust in Wheat: Use resistant cultivars like PBW-343. If early rust pustules appear, spray fermented neem-leaf decoction or sour buttermilk to boost plant immunity.', 'en'),
('Ludhiana Cotton Research', 'Cotton', 'Bollworm Infestation in Cotton: Install yellow sticky traps and pheromone traps at 5 per acre. Spray NSKE (Neem Seed Kernel Extract) at 5% dilution to prevent egg hatching.', 'en')
ON CONFLICT DO NOTHING;

-- 10. Add Indexing for Performance
CREATE INDEX IF NOT EXISTS idx_sovereign_plots_farmer_id ON public.sovereign_plots(farmer_id);
CREATE INDEX IF NOT EXISTS idx_historical_weather_region_day ON public.historical_weather(region, day_of_year);
