const fs = require('fs');
let sql = fs.readFileSync('20260730000000_init_schema.sql', 'utf8');
sql = sql.replace(/CREATE POLICY "(.*?)" ON (\w+)/g, 'DROP POLICY IF EXISTS "$1" ON $2;\nCREATE POLICY "$1" ON $2');
fs.writeFileSync('20260730000000_init_schema.sql', sql);
