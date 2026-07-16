import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'src');
const distDir = path.join(root, 'dist');

function getLatestMtime(dir) {
    let latest = 0;
    const files = fs.readdirSync(dir);
    for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
            latest = Math.max(latest, getLatestMtime(fullPath));
        } else {
            latest = Math.max(latest, stat.mtimeMs);
        }
    }
    return latest;
}

if (!fs.existsSync(distDir)) {
    console.error('❌ dist/ directory does not exist. Run "npm run build" first.');
    process.exit(1);
}

const srcMtime = getLatestMtime(srcDir);
const distMtime = getLatestMtime(distDir);

if (srcMtime > distMtime) {
    console.error('❌ dist/ is stale relative to src/. Run "npm run build" to synchronize.');
    console.error(`src: ${new Date(srcMtime).toISOString()}`);
    console.error(`dist: ${new Date(distMtime).toISOString()}`);
    process.exit(1);
}

console.log('✅ dist/ is in parity with src/.');
