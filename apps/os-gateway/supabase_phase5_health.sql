-- ==============================================================================
-- TRIAIIAG JAYEONE OS - PHASE 5: HEALTH INTELLIGENCE SCHEMA
-- ==============================================================================

-- 1. Expand Products Table
-- Tagging products with specifically recognized health benefits
ALTER TABLE products ADD COLUMN IF NOT EXISTS health_benefits TEXT[] DEFAULT '{}';

-- 2. Health Conditions Mapping Table
-- Links specific benefits (e.g., "Iron-Rich") to vitality goals (e.g., "Iron Powerhouse")
CREATE TABLE IF NOT EXISTS health_conditions_mapping (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    benefit_name TEXT NOT NULL UNIQUE,      -- e.g., "Iron-Rich", "Low Glycemic", "High Beta-Carotene"
    vitality_goal TEXT NOT NULL,           -- e.g., "Iron Powerhouse", "Blood Sugar Balance", "Vision Vitality"
    explanation TEXT,                       -- Why this benefit matters for the goal
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 3. INITIAL MAPPING DATA
INSERT INTO health_conditions_mapping (benefit_name, vitality_goal, explanation)
VALUES 
('Iron-Rich', 'Iron Powerhouse', 'High iron content helps in hemoglobin production and energy levels.'),
('Low Glycemic', 'Blood Sugar Balance', 'Prevents rapid spikes in blood sugar levels.'),
('High Fiber', 'Digestive Ease', 'Aids in regular bowel movements and gut health.'),
('Potassium-Rich', 'Heart Rhythm', 'Helps manage blood pressure through sodium regulation.'),
('Beta-Carotene', 'Vision Vitality', 'Essential for eye health and children''s immune growth.')
ON CONFLICT (benefit_name) DO NOTHING;

-- 4. SAMPLE TAGGING FOR PILOT DATA
UPDATE products SET health_benefits = ARRAY['Iron-Rich', 'Beta-Carotene'] WHERE name ILIKE '%Spinach%';
UPDATE products SET health_benefits = ARRAY['Iron-Rich'] WHERE name ILIKE '%Beetroot%';
UPDATE products SET health_benefits = ARRAY['Low Glycemic'] WHERE name ILIKE '%Bitter Gourd%';
UPDATE products SET health_benefits = ARRAY['Beta-Carotene'] WHERE name ILIKE '%Carrot%';
