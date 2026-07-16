-- Batch 2 Fix: Add GPS coordinates to customers for mapping and companion context
ALTER TABLE customers ADD COLUMN IF NOT EXISTS lat FLOAT8;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS lng FLOAT8;

-- Also add a mock value for the default farmer (id: 1) to ensure the map shows something
UPDATE customers SET lat = 14.7312, lng = 77.8183 WHERE id = '1';
