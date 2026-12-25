-- =====================================================================
-- 🔐 WO-IC-001 FINAL (T4) — W5 disposable-target fence.
-- This seed INSERTs synthetic farmers/customers/orders. It must NEVER
-- run against a live or production database. Fail-closed: the script
-- aborts unless the operator explicitly sets
--   SET th.allow_seed_target = 'disposable';
-- on a DISPOSABLE fixture database only (authority #145/7196510756 W5:
-- "only disposable-target/held mutation fences, no execution against
-- actual data").
-- =====================================================================
DO $$
BEGIN
    IF current_setting('th.allow_seed_target', true) IS DISTINCT FROM 'disposable' THEN
        RAISE EXCEPTION
            '34.0_simulation_seed.sql: refuse-to-run fence (WO-IC-001). This script only runs on disposable fixture databases with SET th.allow_seed_target = ''disposable'';';
    END IF;
END $$;

-- Jayeone OS: Full Simulation Seed (v34.0)
-- 30 Farmers · 40 Customers · 20 Crops · 8 Orders

-- ============================================================
-- SECTION 1: FARMERS (30 total)
-- ============================================================

INSERT INTO farmers (id, name, phone, language, lat, lng, crops, experience) VALUES
-- Group A: 20 Experienced Natural Farmers
('f01a0000-0000-0000-0000-000000000001', 'Kranthi Reddy', '9441000001', 'te', 14.6819, 77.6006, '["Tomato","Chilli","Bitter Gourd"]', '5 years natural farming'),
('f01a0000-0000-0000-0000-000000000002', 'Lakshmi Devi', '9441000002', 'te', 17.9784, 79.5941, '["Brinjal","Ridge Gourd","Drumstick"]', '4 years natural farming'),
('f01a0000-0000-0000-0000-000000000003', 'Ramu Nayak', '9480000003', 'kn', 13.3379, 77.1173, '["Capsicum","Carrot","Beans"]', '6 years natural farming'),
('f01a0000-0000-0000-0000-000000000004', 'Sunita Patil', '9890000004', 'mr', 20.0059, 73.7897, '["Onion","Tomato"]', '7 years natural farming'),
('f01a0000-0000-0000-0000-000000000005', 'Gopal Sharma', '9414000005', 'hi', 27.6167, 75.1417, '["Mustard","Coriander","Fenugreek"]', '3 years natural farming'),
('f01a0000-0000-0000-0000-000000000006', 'Meena Kumari', '9842000006', 'ta', 11.0168, 76.9558, '["Banana","Drumstick","Turmeric"]', '5 years natural farming'),
('f01a0000-0000-0000-0000-000000000007', 'Arjun Singh', '9815000007', 'pa', 30.9010, 75.8573, '["Spinach","Fenugreek","Radish"]', '4 years natural farming'),
('f01a0000-0000-0000-0000-000000000008', 'Priya Menon', '9446000008', 'ml', 10.5276, 76.2144, '["Ginger","Turmeric","Moringa"]', '8 years natural farming'),
('f01a0000-0000-0000-0000-000000000009', 'Suresh Yadav', '9415000009', 'hi', 25.3176, 82.9739, '["Bitter Gourd","Pointed Gourd","Ash Gourd"]', '3 years natural farming'),
('f01a0000-0000-0000-0000-000000000010', 'Kavitha Reddy', '9441000010', 'te', 15.8281, 78.0373, '["Papaya","Groundnut"]', '5 years natural farming'),
('f01a0000-0000-0000-0000-000000000011', 'Balram Patel', '9879000011', 'gu', 22.5645, 72.9536, '["Bottle Gourd","Okra","Cowpea"]', '6 years natural farming'),
('f01a0000-0000-0000-0000-000000000012', 'Ranjit Das', '9434000012', 'bn', 24.1852, 88.2717, '["Cauliflower","Cabbage","Potato"]', '4 years natural farming'),
('f01a0000-0000-0000-0000-000000000013', 'Nirmala Joshi', '9425000013', 'hi', 22.7196, 75.8577, '["Garlic","Onion"]', '5 years natural farming'),
('f01a0000-0000-0000-0000-000000000014', 'Shivappa Gowda', '9448000014', 'kn', 13.0067, 76.1036, '["Capsicum","Beans"]', '9 years natural farming'),
('f01a0000-0000-0000-0000-000000000015', 'Padmaja Nair', '9447000015', 'ml', 10.7867, 76.6548, '["Banana","Coconut"]', '6 years natural farming'),
('f01a0000-0000-0000-0000-000000000016', 'Mahesh Thakur', '9816000016', 'hi', 31.9563, 77.1089, '["Peas","Cauliflower"]', '4 years natural farming'),
('f01a0000-0000-0000-0000-000000000017', 'Sarla Meena', '9413000017', 'hi', 26.9124, 75.7873, '["Coriander","Fennel","Cumin"]', '5 years natural farming'),
('f01a0000-0000-0000-0000-000000000018', 'Bhaskar Reddy', '9441000018', 'te', 17.0575, 79.2671, '["Sorghum","Maize"]', '7 years natural farming'),
('f01a0000-0000-0000-0000-000000000019', 'Usha Rani', '9441000019', 'te', 16.3067, 80.4365, '["Chilli","Okra"]', '3 years natural farming'),
('f01a0000-0000-0000-0000-000000000020', 'Dinesh Verma', '9812000020', 'hi', 29.6857, 76.9905, '["Mustard","Barley"]', '4 years natural farming'),
-- Group B: 10 New Natural Farmers (Month 4 of transition)
('f01b0000-0000-0000-0000-000000000021', 'Ramesh Kumar', '9441000021', 'te', 14.9091, 79.9870, '["Tomato","Okra"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000022', 'Sita Devi', '9470000022', 'hi', 25.5941, 85.1376, '["Brinjal","Bitter Gourd"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000023', 'Vinod Patel', '9879000023', 'gu', 22.3072, 73.1812, '["Bottle Gourd","Cowpea"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000024', 'Kamala Bai', '9425000024', 'hi', 23.2599, 77.4126, '["Spinach","Coriander"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000025', 'Rajesh Nair', '9447000025', 'ml', 9.9312, 76.2673, '["Turmeric","Ginger"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000026', 'Parveen Akhtar', '9415000026', 'hi', 26.8467, 80.9462, '["Pointed Gourd","Tinda"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000027', 'Hema Reddy', '9441000027', 'te', 17.3850, 78.4867, '["Chilli","Capsicum"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000028', 'Santosh Gupta', '9431000028', 'hi', 23.3441, 85.3096, '["Potato","Onion"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000029', 'Fatima Begum', '9448000029', 'hi', 15.3647, 75.1240, '["Beans","Carrot"]', '4 months - transitioning'),
('f01b0000-0000-0000-0000-000000000030', 'Krishnaiah', '9441000030', 'te', 14.4426, 79.9865, '["Ridge Gourd","Snake Gourd"]', '4 months - transitioning')
ON CONFLICT (phone) DO NOTHING;

-- ============================================================
-- SECTION 2: PRODUCTS (20 crops, experienced farmers only)
-- ============================================================

INSERT INTO products (farmer_id, name, price_per_unit, unit, available_quantity, is_active, purity_score, arbiter_status, category) VALUES
-- Kranthi Reddy (F01) — High purity
('f01a0000-0000-0000-0000-000000000001', 'Country Tomato', 45, 'kg', 120, true, 88, 'SAFE', 'vegetables'),
('f01a0000-0000-0000-0000-000000000001', 'Guntur Chilli', 280, 'kg', 40, true, 90, 'SAFE', 'spices'),
('f01a0000-0000-0000-0000-000000000001', 'Bitter Gourd', 60, 'kg', 55, true, 94, 'SAFE', 'vegetables'),
-- Priya Menon (F08) — Specialty items
('f01a0000-0000-0000-0000-000000000008', 'Kerala Ginger', 180, 'kg', 30, true, 84, 'SAFE', 'roots'),
('f01a0000-0000-0000-0000-000000000008', 'Native Turmeric', 220, 'kg', 25, true, 86, 'SAFE', 'roots'),
('f01a0000-0000-0000-0000-000000000008', 'Drumstick', 55, 'kg', 80, true, 99, 'SAFE', 'vegetables'),
-- Ramu Nayak (F03) — Karnataka
('f01a0000-0000-0000-0000-000000000003', 'Capsicum', 95, 'kg', 45, true, 89, 'SAFE', 'vegetables'),
('f01a0000-0000-0000-0000-000000000003', 'Baby Carrot', 70, 'kg', 60, true, 97, 'SAFE', 'vegetables'),
('f01a0000-0000-0000-0000-000000000003', 'French Beans', 80, 'kg', 50, true, 88, 'SAFE', 'vegetables'),
-- Meena Kumari (F06) — Tamil Nadu
('f01a0000-0000-0000-0000-000000000006', 'Nendran Banana', 55, 'dozen', 100, true, 91, 'SAFE', 'fruits'),
('f01a0000-0000-0000-0000-000000000006', 'Drumstick Pods', 45, 'kg', 90, true, 99, 'SAFE', 'vegetables'),
-- Arjun Singh (F07) — Punjab greens
('f01a0000-0000-0000-0000-000000000007', 'Baby Spinach', 40, 'kg', 70, true, 96, 'SAFE', 'leafy'),
('f01a0000-0000-0000-0000-000000000007', 'Methi Leaves', 35, 'kg', 60, true, 95, 'SAFE', 'leafy'),
-- Sarla Meena (F17) — Rajasthan
('f01a0000-0000-0000-0000-000000000017', 'Fresh Coriander', 30, 'bunch', 200, true, 95, 'SAFE', 'herbs'),
('f01a0000-0000-0000-0000-000000000017', 'Organic Cumin', 320, 'kg', 15, true, 93, 'SAFE', 'spices'),
-- Balram Patel (F11) — Gujarat
('f01a0000-0000-0000-0000-000000000011', 'Bottle Gourd', 35, 'kg', 110, true, 93, 'SAFE', 'vegetables'),
('f01a0000-0000-0000-0000-000000000011', 'Bhindi (Okra)', 55, 'kg', 85, true, 87, 'SAFE', 'vegetables'),
-- New farmer F21 (Month 4 - borderline quality)
('f01b0000-0000-0000-0000-000000000021', 'Tomato (Transitional)', 38, 'kg', 30, true, 72, 'MONITOR', 'vegetables'),
('f01b0000-0000-0000-0000-000000000021', 'Okra (Transitional)', 50, 'kg', 20, true, 68, 'MONITOR', 'vegetables'),
-- F25 Rajesh Nair (Month 4 - approaching verified)
('f01b0000-0000-0000-0000-000000000025', 'Young Turmeric', 200, 'kg', 15, true, 78, 'MONITOR', 'roots')
ON CONFLICT (farmer_id, name) DO NOTHING;

-- ============================================================
-- SECTION 3: CUSTOMERS (40 across India)
-- ============================================================

INSERT INTO customers (full_name, phone_number, area, address, status) VALUES
-- South India (14)
('Ananya Sharma', '9441500001', 'Hitech City, Hyderabad', 'Flat 4B, Prestige Towers, Hitech City, Hyderabad 500081', 'active'),
('Ramesh Iyer', '9841500002', 'Anna Nagar, Chennai', '15, 4th Cross Street, Anna Nagar, Chennai 600040', 'active'),
('Sunita Reddy', '9845500003', 'Indiranagar, Bangalore', '23, 12th Main, Indiranagar, Bangalore 560038', 'active'),
('Deepa Nair', '9446500004', 'Thrissur, Kerala', 'Pottamkulam House, Thrissur 680001', 'active'),
('Krishnapriya V', '9847500005', 'Trivandrum, Kerala', '45, Pattom Road, Trivandrum 695004', 'active'),
('Senthil Kumar', '9994500006', 'Coimbatore, Tamil Nadu', '12, Gandhipuram, Coimbatore 641012', 'active'),
('Vijayalakshmi', '9500500007', 'Madurai, Tamil Nadu', '78, SS Colony, Madurai 625016', 'active'),
('Lavanya Reddy', '9849500008', 'Vijayawada, AP', 'Plot 34, Benz Circle, Vijayawada 520010', 'active'),
('Srikanth Rao', '9490500009', 'Tirupati, AP', 'House 12, Balaji Nagar, Tirupati 517501', 'active'),
('Padma Devi', '9440500010', 'Warangal, Telangana', 'H.No 45, Hanamkonda, Warangal 506001', 'active'),
('Rajitha Nair', '9961500011', 'Kochi, Kerala', 'Edappally, Kochi 682024', 'active'),
('Murugan S', '9865500012', 'Salem, Tamil Nadu', '14, Omalur Road, Salem 636004', 'active'),
('Bhavani R', '9444500013', 'Nellore, AP', '23, Trunk Road, Nellore 524001', 'active'),
('Suresh Babu', '9441500014', 'Kakinada, AP', '7-1-45, Main Road, Kakinada 533001', 'active'),
-- North India (10)
('Mohan Lal', '9811500015', 'Dwarka, Delhi', 'A-234, Sector 19, Dwarka, New Delhi 110075', 'active'),
('Priya Mehta', '9820500016', 'Andheri, Mumbai', '301, Sea View Apts, Andheri West, Mumbai 400053', 'active'),
('Rahul Verma', '9914500017', 'Navrangpura, Ahmedabad', '12, Stadium Road, Navrangpura, Ahmedabad 380009', 'active'),
('Neha Gupta', '9319500018', 'Lajpat Nagar, Delhi', 'H-45, Lajpat Nagar II, New Delhi 110024', 'active'),
('Alok Tiwari', '9415500019', 'Lucknow, UP', '23, Hazratganj, Lucknow 226001', 'active'),
('Simran Kaur', '9815500020', 'Chandigarh, Punjab', 'SCO 23, Sector 17, Chandigarh 160017', 'active'),
('Rohit Sharma', '9819500021', 'Saket, Delhi', 'F-12, Saket, New Delhi 110017', 'active'),
('Kiran Bala', '9810500022', 'Jaipur, Rajasthan', '14, Vaishali Nagar, Jaipur 302021', 'active'),
('Aarav Singh', '9811500023', 'Gurgaon, Haryana', 'Tower 4, DLF Phase 2, Gurgaon 122002', 'active'),
('Meenu Verma', '9412500024', 'Agra, UP', 'Civil Lines, Agra 282002', 'active'),
-- West India (8)
('Arjun Das', '9830500025', 'Salt Lake, Kolkata', 'CA-23, Salt Lake City, Kolkata 700064', 'active'),
('Sunita Patil', '9823500026', 'Pune, Maharashtra', 'Koregaon Park, Pune 411001', 'active'),
('Kavita Singh', '9821500027', 'Thane, Maharashtra', 'Hiranandani Estate, Thane 400607', 'active'),
('Yash Patel', '9909500028', 'Surat, Gujarat', 'Vesu, Surat 395007', 'active'),
('Hiral Shah', '9974500029', 'Rajkot, Gujarat', 'Jubilee Circle, Rajkot 360001', 'active'),
('Sneha Joshi', '9422500030', 'Nashik, Maharashtra', 'College Road, Nashik 422005', 'active'),
('Divya Sharma', '9413500031', 'Udaipur, Rajasthan', 'Fatehpura, Udaipur 313001', 'active'),
('Manish Agarwal', '9414500032', 'Jodhpur, Rajasthan', 'Ratanada, Jodhpur 342001', 'active'),
-- East India (5)
('Dipayan Roy', '9831500033', 'Salt Lake, Kolkata', 'EF-45, Sector 3, Salt Lake, Kolkata 700091', 'active'),
('Priti Saha', '9832500034', 'Siliguri, West Bengal', 'Hill Cart Road, Siliguri 734001', 'active'),
('Ravi Kumar', '9430500035', 'Patna, Bihar', 'Boring Road, Patna 800001', 'active'),
('Swati Mishra', '9337500036', 'Bhubaneswar, Odisha', 'Saheed Nagar, Bhubaneswar 751007', 'active'),
('Arun Jha', '9431500037', 'Dhanbad, Jharkhand', 'Hirapur, Dhanbad 826001', 'active'),
-- Central India (3)
('Neha Pandey', '9425500038', 'Bhopal, MP', 'MP Nagar, Bhopal 462011', 'active'),
('Vivek Dubey', '9407500039', 'Raipur, Chhattisgarh', 'Shankar Nagar, Raipur 492001', 'active'),
('Archana Rao', '9421500040', 'Nagpur, Maharashtra', 'Dharampeth, Nagpur 440010', 'active')
ON CONFLICT (phone_number) DO NOTHING;

-- ============================================================
-- SECTION 4: ARBITER DECISIONS (Realistic AI scan history)
-- ============================================================

-- Columns match the real arbiter_decisions schema (from arbiter/route.ts line 904)
-- Real columns: farmer_id, crop_name, disease, confidence, affected_area_pct, intervention,
--               final_status, rule_status, conflict_score, safety_override_fired, created_at
INSERT INTO arbiter_decisions (
  farmer_id, crop_name, disease, confidence, affected_area_pct,
  intervention, final_status, rule_status, conflict_score,
  safety_override_fired, quality_flag, created_at
) VALUES
-- F01 Kranthi - experienced tomato farmer (high confidence, low risk)
(
  'f01a0000-0000-0000-0000-000000000001', 'Tomato', 'Early Blight', 88, 12,
  'Apply neem oil spray 3ml/L every 7 days. Remove affected leaves immediately.',
  'SAFE', 'PASS', 0.05, false, 'high', NOW() - INTERVAL '3 days'
),
-- F08 Priya - ginger with bacterial wilt (high severity)
(
  'f01a0000-0000-0000-0000-000000000008', 'Ginger', 'Bacterial Wilt', 84, 8,
  'Isolate affected plants. Apply Trichoderma viride 5g/L soil drench.',
  'MONITOR', 'WARN', 0.15, false, 'high', NOW() - INTERVAL '5 days'
),
-- F22 Sita - new farmer, Fusarium wilt (low confidence, high disease)
(
  'f01b0000-0000-0000-0000-000000000022', 'Brinjal', 'Fusarium Wilt', 54, 45,
  'Severe soil pathogen. Apply Pseudomonas fluorescens 10g/L. Reduce irrigation. Mulch with straw.',
  'MONITOR', 'WARN', 0.45, false, 'low', NOW() - INTERVAL '2 days'
),
-- F30 Krishnaiah - nematode escalation (very low confidence = escalated)
(
  'f01b0000-0000-0000-0000-000000000030', 'Ridge Gourd', 'Root Knot Nematode', 42, 60,
  'ESCALATED TO FOUNDER TIER: Severe nematode pressure. Apply Paecilomyces lilacinus. Expert intervention required.',
  'ESCALATED', 'ESCALATE', 0.65, true, 'low', NOW() - INTERVAL '1 day'
),
-- F21 Ramesh - improving month 4 (moderate confidence)
(
  'f01b0000-0000-0000-0000-000000000021', 'Tomato', 'Early Blight', 72, 8,
  'Mild symptoms detected. Neem + Copper oxychloride spray. Good progress noted from previous scan.',
  'SAFE', 'PASS', 0.08, false, 'high', NOW() - INTERVAL '4 days'
),
-- F25 Rajesh - approaching verified (high score, healthy)
(
  'f01b0000-0000-0000-0000-000000000025', 'Turmeric', 'Healthy', 78, 0,
  'Crop appears healthy. Maintain current biocontrol schedule. Eligible for marketplace listing.',
  'SAFE', 'PASS', 0.02, false, 'high', NOW() - INTERVAL '6 days'
);

-- ============================================================
-- SECTION 5: REPRESENTATIVE ORDERS (8 lifecycle states)
-- ============================================================

-- Order ORD-001: Happy path - Ananya Sharma buying Kranthi's tomatoes
WITH c1 AS (SELECT id FROM customers WHERE phone_number = '9441500001' LIMIT 1),
p1 AS (SELECT id FROM products WHERE name = 'Country Tomato' LIMIT 1)
INSERT INTO orders (
  customer_id, customer_name, customer_phone, customer_address,
  total_amount, farmer_tip, status, payment_status, delivery_type, request_ip
)
SELECT
  c1.id, 'Ananya Sharma', '9441500001', 'Flat 4B, Prestige Towers, Hyderabad',
  120.00, 10, 'COMPLETED', 'PAID', 'HOME_DELIVERY', '127.0.0.1'
FROM c1, p1;

-- Order ORD-002: F22 brinjal - low purity, should be flagged
WITH c2 AS (SELECT id FROM customers WHERE phone_number = '9841500002' LIMIT 1)
INSERT INTO orders (
  customer_id, customer_name, customer_phone, customer_address,
  total_amount, farmer_tip, status, payment_status, delivery_type, request_ip
)
SELECT
  c2.id, 'Ramesh Iyer', '9841500002', '15, 4th Cross Street, Chennai',
  90.00, 10, 'PENDING_HARVEST', 'PENDING', 'HOME_DELIVERY', '127.0.0.1'
FROM c2;

-- Order ORD-005: Payment failed - inventory should be released
WITH c5 AS (SELECT id FROM customers WHERE phone_number = '9914500017' LIMIT 1)
INSERT INTO orders (
  customer_id, customer_name, customer_phone, customer_address,
  total_amount, farmer_tip, status, payment_status, delivery_type, request_ip
)
SELECT
  c5.id, 'Rahul Verma', '9914500017', 'Stadium Road, Ahmedabad',
  70.00, 10, 'CANCELLED', 'FAILED', 'HOME_DELIVERY', '127.0.0.1'
FROM c5;

-- Order ORD-006: In verification
WITH c6 AS (SELECT id FROM customers WHERE phone_number = '9845500003' LIMIT 1)
INSERT INTO orders (
  customer_id, customer_name, customer_phone, customer_address,
  total_amount, farmer_tip, status, payment_status, delivery_type, request_ip
)
SELECT
  c6.id, 'Sunita Reddy', '9845500003', 'Indiranagar, Bangalore',
  200.00, 10, 'IN_VERIFICATION', 'PAID', 'HOME_DELIVERY', '127.0.0.1'
FROM c6;

-- Order ORD-007: Out for delivery
WITH c7 AS (SELECT id FROM customers WHERE phone_number = '9446500004' LIMIT 1)
INSERT INTO orders (
  customer_id, customer_name, customer_phone, customer_address,
  total_amount, farmer_tip, status, payment_status, delivery_type, request_ip
)
SELECT
  c7.id, 'Deepa Nair', '9446500004', 'Pottamkulam House, Thrissur',
  450.00, 10, 'OUT_FOR_DELIVERY', 'PAID', 'HOME_DELIVERY', '127.0.0.1'
FROM c7;

-- Shield alert from F30's nematode detection
INSERT INTO shield_alerts (
  origin_zone_id, discovery_farmer_id, disease_label,
  verified_cure_text, ai_verification_score, broadcast_radius_km, active, request_ip
)
VALUES (
  'ap-south-zone',
  'f01b0000-0000-0000-0000-000000000030',
  'Root Knot Nematode',
  'Apply Paecilomyces lilacinus 5g per plant. Rotate with non-host crops. Avoid excess irrigation. Inter-crop with marigold.',
  0.42,
  15,
  true,
  '127.0.0.1'
);

-- ============================================================
-- VERIFICATION QUERIES (Run these to confirm seed worked)
-- ============================================================

-- SELECT COUNT(*) FROM farmers;           -- Expect: 30
-- SELECT COUNT(*) FROM products;          -- Expect: 20+
-- SELECT COUNT(*) FROM customers;         -- Expect: 40
-- SELECT COUNT(*) FROM orders;            -- Expect: 5+
-- SELECT COUNT(*) FROM arbiter_decisions; -- Expect: 6+
-- SELECT COUNT(*) FROM shield_alerts;     -- Expect: 1+
-- SELECT name, purity_score, arbiter_status FROM products ORDER BY purity_score ASC; -- Check honest scores
