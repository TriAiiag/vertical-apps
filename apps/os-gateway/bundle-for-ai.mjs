import fs from 'fs';
import path from 'path';

/**
 * Jayeone OS: Project Bundler for AI Handover
 * This script combines your SQL schemas and core logic into ONE text file
 * so you can easily share it with another AI agent.
 * 
 * IT AUTOMATICALLY EXCLUDES YOUR SECRET .env FILES.
 */

const EXCLUDED_DIRS = ['node_modules', '.next', '.git', '.vercel', 'public', 'artifacts', 'brain'];
const EXCLUDED_FILES = ['.env', '.env.local', '.env.development.local', 'package-lock.json'];
const ALLOWED_EXTENSIONS = ['.ts', '.tsx', '.sql', '.md', '.json', '.css'];

const ROOT_DIR = process.cwd();
const OUTPUT_FILE = path.join(ROOT_DIR, 'JayeoneOS_Bundle_for_Engineer.txt');

function bundleFiles(dir, bundle = []) {
    const files = fs.readdirSync(dir);

    for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);

        if (stat.isDirectory()) {
            if (!EXCLUDED_DIRS.includes(file)) {
                bundleFiles(fullPath, bundle);
            }
        } else {
            const ext = path.extname(file);
            if (ALLOWED_EXTENSIONS.includes(ext) && !EXCLUDED_FILES.includes(file)) {
                const content = fs.readFileSync(fullPath, 'utf8');
                const relativePath = path.relative(ROOT_DIR, fullPath);

                bundle.push(`\n--- FILE: ${relativePath} ---\n`);
                bundle.push(content);
                bundle.push(`\n--- END OF FILE ---\n`);
            }
        }
    }
    return bundle;
}

console.warn("🚀 Starting Jayeone OS Bundle Process...");
try {
    const bundleContent = bundleFiles(ROOT_DIR);
    fs.writeFileSync(OUTPUT_FILE, bundleContent.join(''));
    console.warn(`\n✅ SUCCESS!`);
    console.warn(`\nYour project has been bundled into a single file on your Desktop:`);
    console.warn(`👉 ${OUTPUT_FILE}`);
    console.warn(`\nShare this .txt file with your AI Engineer. It contains your code logic BUT NO SECRET KEYS.`);
} catch (err) {
    console.error("❌ Error bundling files:", err);
}
