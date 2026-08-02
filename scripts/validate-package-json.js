// Validate package.json overrides don't use nested objects which break npm
const fs = require('fs');
const path = require('path');

const pkgPath = path.join(process.cwd(), 'package.json');
if (!fs.existsSync(pkgPath)) process.exit(0);

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
if (!pkg.overrides) {
  console.log('No overrides present — OK');
  process.exit(0);
}

for (const [k, v] of Object.entries(pkg.overrides)) {
  if (typeof v === 'object') {
    console.error(`Invalid nested override detected for key "${k}". Use "parent > dep" flat syntax.`);
    process.exit(2);
  }
}

console.log('package.json overrides look OK');
