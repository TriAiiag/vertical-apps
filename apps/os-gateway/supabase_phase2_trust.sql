-- NEW: Family Members Table (For Health Profiles)
CREATE TABLE IF NOT EXISTS family_members (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  age integer NOT NULL,
  conditions text[] DEFAULT '{}',
  created_at timestamp with time zone DEFAULT now()
);

-- NEW: Farmer Verification Table (The "KYF" - Know Your Farmer system)
-- Updated for "Soft Verification" (Social Trust model)
CREATE TABLE IF NOT EXISTS farmer_verification (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  farmer_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  ownership_type text DEFAULT 'owner', -- owner, leasor
  land_records_url text, -- Optional for leasors
  live_farm_video_url text NOT NULL, -- MANDATORY physical proof
  vouched_by_id uuid REFERENCES auth.users(id), -- Referral from another verified farmer
  trust_score integer DEFAULT 50, -- 0 to 100 based on activity
  farm_latitude float8,
  farm_longitude float8,
  status text DEFAULT 'pending', -- pending, verified, rejected
  rejection_reason text,
  verified_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now()
);

-- NEW: AI Seed Library (Training Data)
CREATE TABLE IF NOT EXISTS ai_seed_library (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  farmer_id uuid REFERENCES auth.users(id),
  image_url text NOT NULL,
  crop_type text,
  disease_label text, -- AI Suggestion
  is_verified boolean DEFAULT false, -- If farmer confirmed it
  gps_lat float8,
  gps_lng float8,
  created_at timestamp with time zone DEFAULT now()
);

-- Security: Enable RLS
ALTER TABLE family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_verification ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_seed_library ENABLE ROW LEVEL SECURITY;

-- Policies for family
CREATE POLICY "See own family" ON family_members FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Add own family" ON family_members FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Policies for farmer verification
CREATE POLICY "Farmers can see own verification" ON farmer_verification FOR SELECT USING (auth.uid() = farmer_id);
CREATE POLICY "Farmers can submit verification" ON farmer_verification FOR INSERT WITH CHECK (auth.uid() = farmer_id);

-- ==========================================
-- 🛡️ JOINT LIABILITY & VOUCHING PROTOCOL (Handover from Lead AI Engineer)
-- ==========================================

-- Reputation & Vouching Triggers
-- Logic: If a farmer's status changes to 'blacklisted', audit their entire referral chain.

CREATE OR REPLACE FUNCTION audit_referral_chain()
RETURNS TRIGGER AS $$
BEGIN
    -- If a farmer is blacklisted for chemical use/fraud
    IF (NEW.status = 'blacklisted' AND OLD.status <> 'blacklisted') THEN
        
        -- A. Find the person who vouched for them
        UPDATE farmer_verification
        SET trust_score = trust_score - 20, -- Significant penalty
            status = 'under_review'
        WHERE farmer_id = NEW.vouched_by_id; -- Using vouched_by_id from the table
        
        -- B. Flag all farmers that THIS blacklisted person vouched for
        UPDATE farmer_verification
        SET status = 'under_review',
            rejection_reason = 'Flagged due to referral chain contamination from ' || NEW.farmer_id
        WHERE vouched_by_id = NEW.farmer_id;
        
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER on_farmer_blacklist
AFTER UPDATE ON farmer_verification
FOR EACH ROW EXECUTE FUNCTION audit_referral_chain();
