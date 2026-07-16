const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({path: '.env.local'});
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const diseaseDetectionsSQL = `
CREATE TABLE IF NOT EXISTS disease_detections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  crop TEXT NOT NULL,
  disease TEXT NOT NULL,
  disease_te TEXT,
  confidence INTEGER NOT NULL,
  remedy JSONB NOT NULL,
  model_used TEXT NOT NULL,
  escalate BOOLEAN DEFAULT FALSE,
  source_text TEXT,
  reasoning TEXT,
  image_url TEXT,
  followup_status TEXT DEFAULT 'pending' CHECK (followup_status IN ('pending', 'prompted', 'responded', 'resolved')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE disease_detections ENABLE ROW LEVEL SECURITY;

-- Allow all service key operations
CREATE POLICY "Enable all for service key" ON disease_detections FOR ALL USING (true) WITH CHECK (true);

-- Allow public inserts (so edge API can log them directly)
CREATE POLICY "Enable insert for all" ON disease_detections FOR INSERT WITH CHECK (true);

-- Allow public selects
CREATE POLICY "Enable read for all" ON disease_detections FOR SELECT USING (true);


CREATE OR REPLACE VIEW remedy_effectiveness AS
SELECT
  remedy->>'immediate' as remedy_name,
  crop,
  disease,
  COUNT(*) as times_prescribed,
  SUM(CASE WHEN followup_status = 'resolved' THEN 1 ELSE 0 END) as successes,
  ROUND(SUM(CASE WHEN followup_status = 'resolved' THEN 1 ELSE 0 END)::NUMERIC / NULLIF(COUNT(*), 0) * 100, 2) as success_rate
FROM disease_detections
GROUP BY remedy->>'immediate', crop, disease;
`;

const customers = [
  { name: 'Kranthi Kumar', phone: '9988776655', city: 'Anantapur', area: 'AP', status: 'active' },
  { name: 'Srinivas Rao', phone: '9988776651', city: 'Hyderabad', area: 'Kukatpally', status: 'active' },
  { name: 'Ramesh Naidu', phone: '9988776652', city: 'Visakhapatnam', area: 'AP', status: 'active' },
  { name: 'Venkat Reddy', phone: '9988776653', city: 'Bangalore', area: 'Whitefield', status: 'active' },
  { name: 'Arjun Das', phone: '9988776654', city: 'Hyderabad', area: 'Gachibowli', status: 'active' },
  { name: 'Ram Charan', phone: '9988776656', city: 'AP', area: 'Godavari', status: 'active' },
  { name: 'Sudhir V', phone: '9988776657', city: 'Bangalore', area: 'Koramangala', status: 'active' },
  { name: 'Krishna Raj', phone: '9988776658', city: 'AP', area: 'Nellore', status: 'active' },
  { name: 'Mahesh Babu', phone: '9988776659', city: 'Hyderabad', area: 'Jubilee Hills', status: 'active' },
  { name: 'Pawan Kalyan', phone: '9988776610', city: 'AP', area: 'Guntur', status: 'active' }
];

async function run() {
  console.warn("Running N1 SQL...");
  const { error: sqlError } = await supabase.rpc('exec_sql', { sql: diseaseDetectionsSQL }).select();

  // If rpc execution fails (because standard Supabase does not have generic exec_sql), fallback strategy: I can't do generic SQL from JS client without an RPC or the database postgres connection string. Wait, standard JS client doesn't support raw SQL properly unless via postgres connection string! I need to use psql or we have to use the browser agent. Look at the error.
  if (sqlError) {
    console.error("RPC Error:", sqlError.message);
    console.warn("Since exec_sql might not exist, I will use POSTGRES URL if available, or I'll just skip inserting via js here and use psql / supabase cli.")
  }

  console.warn("Running N3 Customer Inserts...");
  const { data, error } = await supabase.from('customers').insert(customers).select();
  if (error) {
    console.error("Error inserting customers:", error.message);
  } else {
    console.warn("Inserted customers correctly:", data.length);
  }
}
run();
